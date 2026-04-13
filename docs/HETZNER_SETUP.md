# Hetzner PostgreSQL Setup Guide

Complete guide to set up a production PostgreSQL server on Hetzner Cloud for Neonomos.

**Server**: Hetzner CPX21 (3 vCPU, 4GB RAM, 80GB SSD) — ~$8-10 USD/month
**Location**: Hillsboro, OR (US West)
**Stack**: PostgreSQL 16 + pgvector + PgBouncer + automated backups

---

## Step 1: Create the server

1. Go to [console.hetzner.cloud](https://console.hetzner.cloud)
2. Create a new project (e.g., "neonomos")
3. Add a server:
   - **Location**: Hillsboro (hil1) — US West
   - **Image**: Ubuntu 24.04
   - **Type**: CPX21 (Shared vCPU, 3 cores, 4GB RAM, 80GB SSD)
   - **Networking**: Public IPv4 + IPv6
   - **SSH Key**: Add your public key (`cat ~/.ssh/id_ed25519.pub`)
   - **Name**: `neonomos-db`
4. Note the IP address after creation

```bash
# Test connection
ssh root@YOUR_SERVER_IP
```

---

## Step 2: Secure the server

```bash
# Update system
apt update && apt upgrade -y

# Create a non-root user
adduser neonomos
usermod -aG sudo neonomos

# Disable root SSH login
sed -i 's/PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config
sed -i 's/#PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config
systemctl restart ssh

# Configure firewall
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp        # SSH
ufw allow 6432/tcp      # PgBouncer (NOT raw Postgres 5432)
ufw enable

# Verify
ufw status
```

> **Important**: We expose PgBouncer (6432), NOT PostgreSQL directly (5432). PostgreSQL only listens on localhost.

---

## Step 3: Install PostgreSQL 16 + pgvector

```bash
# Add PostgreSQL APT repository
apt install -y curl ca-certificates
install -d /usr/share/postgresql-common/pgdg
curl -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc --fail https://www.postgresql.org/media/keys/ACCC4CF8.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" > /etc/apt/sources.list.d/pgdg.list

apt update
apt install -y postgresql-16 postgresql-16-pgvector

# Verify
psql --version    # Should show 16.x
```

---

## Step 4: Configure PostgreSQL

```bash
# Switch to postgres user
sudo -u postgres psql
```

Inside psql:

```sql
-- Create database and user
CREATE USER neonomos WITH PASSWORD 'GENERATE_A_STRONG_PASSWORD_HERE';
CREATE DATABASE juridicomotor OWNER neonomos;

-- Connect to the new database
\c juridicomotor

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Grant permissions
GRANT ALL PRIVILEGES ON DATABASE juridicomotor TO neonomos;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO neonomos;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO neonomos;

\q
```

Edit PostgreSQL config:

```bash
# postgresql.conf — performance tuning for 4GB RAM
sudo nano /etc/postgresql/16/main/postgresql.conf
```

Set these values:

```ini
# Connection settings
listen_addresses = 'localhost'     # Only PgBouncer connects, not external
max_connections = 50               # PgBouncer handles external pooling
port = 5432

# Memory (tuned for 4GB RAM)
shared_buffers = 1GB               # 25% of RAM
effective_cache_size = 3GB         # 75% of RAM
work_mem = 16MB
maintenance_work_mem = 256MB

# WAL / Durability
wal_level = replica                # Enables PITR backups
max_wal_size = 1GB
min_wal_size = 80MB
archive_mode = on
archive_command = 'test ! -f /var/lib/postgresql/wal_archive/%f && cp %p /var/lib/postgresql/wal_archive/%f'

# Query planning
random_page_cost = 1.1             # SSD storage
effective_io_concurrency = 200     # SSD storage

# Statement timeout (matches current app config)
statement_timeout = '30s'

# Logging
log_min_duration_statement = 1000  # Log queries > 1 second
log_statement = 'ddl'              # Log schema changes
```

Create WAL archive directory:

```bash
sudo mkdir -p /var/lib/postgresql/wal_archive
sudo chown postgres:postgres /var/lib/postgresql/wal_archive
```

Edit `pg_hba.conf` for local auth:

```bash
sudo nano /etc/postgresql/16/main/pg_hba.conf
```

Add/modify:

```
# Local connections (PgBouncer)
local   all   neonomos   scram-sha-256
host    all   neonomos   127.0.0.1/32   scram-sha-256
```

Restart PostgreSQL:

```bash
sudo systemctl restart postgresql
sudo systemctl enable postgresql

# Verify
sudo -u postgres psql -c "SELECT version();"
```

---

## Step 5: Install and configure PgBouncer

```bash
apt install -y pgbouncer
```

Edit PgBouncer config:

```bash
sudo nano /etc/pgbouncer/pgbouncer.ini
```

```ini
[databases]
juridicomotor = host=127.0.0.1 port=5432 dbname=juridicomotor

[pgbouncer]
listen_addr = 0.0.0.0
listen_port = 6432
auth_type = scram-sha-256
auth_file = /etc/pgbouncer/userlist.txt

# Pool settings
pool_mode = transaction
default_pool_size = 20
max_client_conn = 200
min_pool_size = 2
reserve_pool_size = 5
reserve_pool_timeout = 3

# Timeouts
server_connect_timeout = 5
server_idle_timeout = 30
query_timeout = 30

# Logging
log_connections = 1
log_disconnections = 1
log_pooler_errors = 1

# Admin
admin_users = neonomos
stats_users = neonomos
```

Create the userlist file:

```bash
# Generate the password hash
sudo -u postgres psql -c "SELECT concat('\"neonomos\" \"', passwd, '\"') FROM pg_shadow WHERE usename = 'neonomos';" -t > /tmp/userlist.txt
sudo cp /tmp/userlist.txt /etc/pgbouncer/userlist.txt
  sudo chown postgres:postgres /etc/pgbouncer/userlist.txt                      
  sudo chmod 600 /etc/pgbouncer/userlist.txt   
```

Start PgBouncer:

```bash
sudo systemctl restart pgbouncer
sudo systemctl enable pgbouncer

# Verify connection through PgBouncer
psql -h 127.0.0.1 -p 6432 -U neonomos -d juridicomotor -c "SELECT 1;"
```

---

## Step 6: SSL/TLS for external connections

```bash
# Generate self-signed certificate (valid for 10 years)
sudo mkdir -p /etc/pgbouncer/ssl
sudo openssl req -new -x509 -days 3650 -nodes \
  -out /etc/pgbouncer/ssl/server.crt \
  -keyout /etc/pgbouncer/ssl/server.key \
  -subj "/CN=neonomos-db"
sudo chown pgbouncer:pgbouncer /etc/pgbouncer/ssl/*
sudo chmod 600 /etc/pgbouncer/ssl/server.key
```

Add to `pgbouncer.ini`:

```ini
# TLS
client_tls_sslmode = require
client_tls_cert_file = /etc/pgbouncer/ssl/server.crt
client_tls_key_file = /etc/pgbouncer/ssl/server.key
```

Restart:

```bash
sudo systemctl restart pgbouncer
```

---

## Step 7: Automated backups

```bash
# Create backup script
sudo nano /usr/local/bin/pg-backup.sh
```

```bash
#!/bin/bash
set -euo pipefail

BACKUP_DIR="/var/backups/postgresql"
RETENTION_DAYS=14
DB_NAME="juridicomotor"
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/${DB_NAME}_${DATE}.sql.gz"

mkdir -p "$BACKUP_DIR"

# Dump and compress
sudo -u postgres pg_dump "$DB_NAME" | gzip > "$BACKUP_FILE"

# Remove backups older than retention period
find "$BACKUP_DIR" -name "*.sql.gz" -mtime +${RETENTION_DAYS} -delete

# Log
echo "$(date): Backup completed: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))" >> /var/log/pg-backup.log
```

```bash
sudo chmod +x /usr/local/bin/pg-backup.sh

# Test it
sudo /usr/local/bin/pg-backup.sh

# Schedule daily backup at 4am UTC
(sudo crontab -l 2>/dev/null; echo "0 4 * * * /usr/local/bin/pg-backup.sh") | sudo crontab -

# Verify cron
sudo crontab -l
```

---

## Step 8: Set your .env

Your `DATABASE_POOLER_URL` for Vercel (through PgBouncer):

```env
DATABASE_POOLER_URL="postgresql://neonomos:YOUR_PASSWORD@YOUR_SERVER_IP:6432/juridicomotor?sslmode=require"
```

Your `DATABASE_URL` for migrations and scraper (direct connection via SSH tunnel):

```env
DATABASE_URL="postgresql://neonomos:YOUR_PASSWORD@localhost:5432/juridicomotor"
```

> Port 5432 is NOT exposed publicly. Use SSH tunnel for direct connections.

---

## Step 9: Apply Prisma migrations

SSH tunnel (recommended — no firewall change needed):

```bash
# From your local machine — open tunnel
ssh -L 5432:localhost:5432 neonomos@YOUR_SERVER_IP

# In another terminal — run migrations through tunnel
DATABASE_URL="postgresql://neonomos:YOUR_PASSWORD@localhost:5432/juridicomotor" npx prisma migrate deploy
```

---

## Step 10: Data migration (restore from dump)

### Upload and restore on Hetzner

```bash
# Upload dump to server
scp neonomos_data.custom neonomos@YOUR_SERVER_IP:/tmp/

# SSH into server and restore
ssh neonomos@YOUR_SERVER_IP
pg_restore --data-only --no-owner --no-privileges --disable-triggers \
  -h 127.0.0.1 -p 5432 -U neonomos -d juridicomotor \
  /tmp/neonomos_data.custom
rm /tmp/neonomos_data.custom
```

### Rebuild HNSW indexes

```bash
sudo -u postgres psql juridicomotor
```

```sql
SET statement_timeout = 0;
SET maintenance_work_mem = '256MB';

CREATE INDEX IF NOT EXISTS articles_embedding_idx
  ON articles USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS jurisprudence_embedding_idx
  ON jurisprudence USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS cidh_cases_embedding_idx
  ON cidh_cases USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
```

### Verify data integrity

```sql
SELECT 'articles' as tbl, count(*) FROM articles
UNION ALL SELECT 'jurisprudence', count(*) FROM jurisprudence
UNION ALL SELECT 'legal_codes', count(*) FROM legal_codes
UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'source_documents', count(*) FROM source_documents;

-- Verify embeddings
SELECT count(*) FROM articles WHERE embedding IS NOT NULL;
SELECT count(*) FROM jurisprudence WHERE embedding IS NOT NULL;

-- Verify HNSW indexes
SELECT indexname FROM pg_indexes WHERE indexname LIKE '%embedding%';
```

---

## Step 11: Monitoring

```bash
# Check PostgreSQL status
sudo systemctl status postgresql

# Check PgBouncer status
sudo systemctl status pgbouncer

# Check active connections
sudo -u postgres psql -c "SELECT count(*) FROM pg_stat_activity;"

# Check PgBouncer stats
psql -h 127.0.0.1 -p 6432 -U neonomos pgbouncer -c "SHOW POOLS;"

# Check disk usage
df -h /var/lib/postgresql

# Check backup status
cat /var/log/pg-backup.log | tail -5
```

---

## Security checklist

- [x] Root SSH login disabled
- [x] Password SSH login disabled (key-only)
- [x] Firewall allows only SSH (22) and PgBouncer (6432)
- [x] PostgreSQL listens only on localhost
- [x] PgBouncer requires SSL
- [x] Database user has scram-sha-256 auth
- [x] Strong password for database user
- [x] Automated daily backups with 14-day retention
- [x] WAL archiving enabled for point-in-time recovery
- [x] Slow query logging (>1s)
- [x] Statement timeout (30s default, scraper overrides to 0)
- [ ] Optional: Hetzner Cloud Firewall as additional layer
- [ ] Optional: Fail2ban for SSH brute force protection
