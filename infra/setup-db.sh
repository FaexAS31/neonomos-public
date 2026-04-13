#!/bin/bash
# Neonomos — PostgreSQL + pgvector setup on Hetzner CX22
# Run as root on a fresh Ubuntu 24.04 server
#
# Usage: bash setup-db.sh <DB_PASSWORD> [ALLOWED_IP]
#   DB_PASSWORD: password for the 'neonomos' PostgreSQL user
#   ALLOWED_IP:  IP to allow through firewall (your IP / Vercel)
#                If omitted, allows all (less secure, use with SSL)

set -euo pipefail

DB_PASSWORD="${1:?Usage: bash setup-db.sh <DB_PASSWORD> [ALLOWED_IP]}"
ALLOWED_IP="${2:-}"
DB_NAME="neonomos"
DB_USER="neonomos"
PG_VERSION="16"

echo "============================================"
echo "Neonomos DB Setup — PostgreSQL $PG_VERSION + pgvector"
echo "============================================"

# 1. System updates
echo "[1/8] Updating system..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get upgrade -y -qq

# 2. Install PostgreSQL 16
echo "[2/8] Installing PostgreSQL $PG_VERSION..."
apt-get install -y -qq postgresql-$PG_VERSION postgresql-$PG_VERSION-pgvector

# 3. Configure PostgreSQL for 4GB RAM server
echo "[3/8] Tuning PostgreSQL for CX22 (4GB RAM)..."
PG_CONF="/etc/postgresql/$PG_VERSION/main/postgresql.conf"
PG_HBA="/etc/postgresql/$PG_VERSION/main/pg_hba.conf"

cat >> "$PG_CONF" << 'PGCONF'

# === Neonomos tuning (4GB RAM, SSD) ===
# Memory
shared_buffers = 1GB
effective_cache_size = 3GB
work_mem = 16MB
maintenance_work_mem = 256MB

# Connections
max_connections = 100
superuser_reserved_connections = 3

# WAL
wal_buffers = 16MB
checkpoint_completion_target = 0.9
max_wal_size = 2GB

# Query planner
random_page_cost = 1.1
effective_io_concurrency = 200
default_statistics_target = 100

# Logging
log_min_duration_statement = 1000
log_line_prefix = '%m [%p] %q%u@%d '

# Locale for Spanish FTS
default_text_search_config = 'pg_catalog.spanish'

# Listen on all interfaces
listen_addresses = '*'
PGCONF

# 4. Configure authentication (allow remote connections with password)
echo "[4/8] Configuring authentication..."

# Allow SSL connections from anywhere (Vercel IPs are dynamic)
cat >> "$PG_HBA" << 'HBA'

# Neonomos — remote connections
hostssl all neonomos 0.0.0.0/0 scram-sha-256
hostssl all neonomos ::/0 scram-sha-256
HBA

# 5. Enable and configure SSL
echo "[5/8] Configuring SSL..."
# PostgreSQL on Ubuntu comes with self-signed certs by default
# For production, replace with Let's Encrypt or proper certs
sed -i "s/#ssl = off/ssl = on/" "$PG_CONF"

# 6. Create database and user
echo "[6/8] Creating database and user..."
systemctl restart postgresql

sudo -u postgres psql << EOSQL
-- Create user
CREATE USER $DB_USER WITH PASSWORD '$DB_PASSWORD' CREATEDB;

-- Create database
CREATE DATABASE $DB_NAME OWNER $DB_USER;

-- Connect and enable extensions
\c $DB_NAME

-- pgvector for embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- pg_trgm for fuzzy text search
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Grant permissions
GRANT ALL PRIVILEGES ON DATABASE $DB_NAME TO $DB_USER;
GRANT ALL ON SCHEMA public TO $DB_USER;

-- Verify
SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector', 'uuid-ossp', 'pg_trgm');
EOSQL

echo "  Database '$DB_NAME' created with pgvector enabled."

# 7. Firewall (UFW)
echo "[7/8] Configuring firewall..."
apt-get install -y -qq ufw

ufw default deny incoming
ufw default allow outgoing
ufw allow ssh

if [ -n "$ALLOWED_IP" ]; then
    ufw allow from "$ALLOWED_IP" to any port 5432 proto tcp comment "Neonomos DB"
    echo "  Firewall: PostgreSQL open only for $ALLOWED_IP"
else
    ufw allow 5432/tcp comment "Neonomos DB"
    echo "  Firewall: PostgreSQL open (protected by SSL + password)"
fi

ufw --force enable

# 8. Setup automated backups
echo "[8/8] Setting up daily backups..."
mkdir -p /var/backups/postgresql
chown postgres:postgres /var/backups/postgresql

cat > /usr/local/bin/pg-backup.sh << 'BACKUP'
#!/bin/bash
# Daily PostgreSQL backup — keeps 7 days
BACKUP_DIR="/var/backups/postgresql"
DB_NAME="neonomos"
DATE=$(date +%Y%m%d_%H%M%S)

# Dump with compression
pg_dump -U postgres -Fc "$DB_NAME" > "$BACKUP_DIR/${DB_NAME}_${DATE}.dump"

# Remove backups older than 7 days
find "$BACKUP_DIR" -name "*.dump" -mtime +7 -delete

echo "$(date): Backup ${DB_NAME}_${DATE}.dump created ($(du -h "$BACKUP_DIR/${DB_NAME}_${DATE}.dump" | cut -f1))"
BACKUP
chmod +x /usr/local/bin/pg-backup.sh

# Cron: daily at 3 AM
echo "0 3 * * * postgres /usr/local/bin/pg-backup.sh >> /var/log/pg-backup.log 2>&1" | crontab -u postgres -

echo ""
echo "============================================"
echo "Setup complete!"
echo "============================================"
echo ""
echo "Connection string:"
echo "  postgresql://$DB_USER:$DB_PASSWORD@$(hostname -I | awk '{print $1}'):5432/$DB_NAME?sslmode=require"
echo ""
echo "Test connection:"
echo "  psql \"postgresql://$DB_USER:$DB_PASSWORD@$(hostname -I | awk '{print $1}'):5432/$DB_NAME?sslmode=require\""
echo ""
echo "Next steps:"
echo "  1. Copy the connection string above"
echo "  2. Set DATABASE_URL in your .env and Vercel"
echo "  3. Run: npx prisma migrate deploy"
echo "  4. Re-scrape: jm-scrape run --jurisdiction bc --full"
echo ""
echo "Backups: daily at 3 AM → /var/backups/postgresql/"
echo "Restore: pg_restore -U postgres -d neonomos /var/backups/postgresql/<file>.dump"
