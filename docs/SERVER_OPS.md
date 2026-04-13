# Server Operations Guide — Neonomos

Day-to-day operations, maintenance, and troubleshooting for the Hetzner server.
For initial setup, see `HETZNER_SETUP.md`.

**Server**: `neonomos@YOUR_SERVER_IP` — Hetzner CPX21, Ubuntu 24.04
**Database**: PostgreSQL 16 + pgvector + PgBouncer (port 6432)
**Scraper env**: `~/scraper/.venv/` (Python 3.12 venv, installed 2026-03-19)

---

## Quick Reference

```bash
# SSH into server
ssh neonomos@YOUR_SERVER_IP

# Activate scraper environment
cd ~/scraper && source .venv/bin/activate

# Set environment (run once per session or add to ~/.bashrc)
export DATABASE_URL="postgresql://neonomos:Neon0mos-DB-2026@localhost:5432/juridicomotor"
export OPENAI_API_KEY="sk-..."

# Attach to running scrape
tmux attach -t scrape

# Monitor scrape progress remotely (without attaching)
ssh neonomos@YOUR_SERVER_IP "tmux capture-pane -t scrape -p -S -50 | tail -20"

# Clear zombie DB connections (if scraper was killed mid-transaction)
psql -U neonomos juridicomotor -c "SELECT pg_terminate_backend(pid) FROM pg_locks WHERE pid != pg_backend_pid();"
```

---

## 1. Scraping Laws

### Run BC state laws (164 leyes)

```bash
python3 -m src.cli run --jurisdiction bc 2>&1 | tee /tmp/scrape_bc.log
```

### Run federal laws (317 leyes)

```bash
python3 -m src.cli run --jurisdiction federal 2>&1 | tee /tmp/scrape_federal.log
```

### Run a single code

```bash
python3 -m src.cli run --code codigo_civil_federal
```

### Dry run (parse without DB writes)

```bash
python3 -m src.cli run --code codigo_civil_federal --dry-run
```

### Full re-scrape (ignore diff, re-process everything)

```bash
python3 -m src.cli run --jurisdiction bc --full
```

> **Note**: The scraper working directory must be `/tmp/scraper/` (or wherever the scraper source is).
> The scraper sets `statement_timeout = 0` internally — bulk vector inserts with HNSW are slow.

### Install Tesseract OCR (for scanned PDFs)

Some BC reglamentos are scanned image PDFs with no text layer. The scraper uses
PyMuPDF's OCR integration which requires Tesseract:

```bash
sudo apt install -y tesseract-ocr tesseract-ocr-spa
```

Without Tesseract, scanned PDFs are skipped with an error log. With it installed,
PyMuPDF automatically OCRs pages and the fallback extraction produces SEC-N sections.

---

## 2. Jurisprudence (SJF)

### Load tesis from SJF

```bash
python3 -m src.cli sjf --materias Penal,Civil,Constitucional,Laboral,Administrativa --max-tesis 999999
```

### Generate embeddings + link to articles

```bash
python3 -m src.cli link-juris --generate-embeddings --threshold 0.70 --top-k 5
```

---

## 3. Generate Article Summaries

Fills `articles.summary` and `articles.knowledge_path` using GPT-4o-mini.
Only processes rows where `summary IS NULL` — safe to re-run.

### Copy script to server (from local machine)

```bash
scp scripts/generate-summaries.py neonomos@<HETZNER_IP>:/tmp/scraper/
```

### Run on server

```bash
# Small batch first
python3 /tmp/scraper/generate-summaries.py --dry-run --limit=10

# Production run
python3 /tmp/scraper/generate-summaries.py --limit=25000
```

**Timing**: ~500ms/article. 25K articles ~ 3.5 hours.
**Cost**: ~$2-5 with GPT-4o-mini.

---

## 4. Full Data Activation (All Steps)

The resilient runner executes all 5 pipeline steps with auto-retry:

```bash
cd /tmp/scraper   # or wherever scraper source lives
./run_resilient.sh
```

Steps:
1. BC state laws (164)
2. Federal laws (317)
3. SJF jurisprudence (~310K tesis)
4. Jurisprudence embeddings + linking
5. Article summaries (GPT-4o-mini)

It also drops/rebuilds HNSW indexes for bulk speed.

---

## 5. Service Management

### Check service status

```bash
sudo systemctl status postgresql
sudo systemctl status pgbouncer
```

### Restart services

```bash
sudo systemctl restart postgresql
sudo systemctl restart pgbouncer
```

### Reboot server

Only do this when no scrape/summary job is running.

```bash
sudo reboot
```

Wait ~30s, then reconnect and verify:

```bash
ssh neonomos@<HETZNER_IP>
sudo systemctl status postgresql pgbouncer
```

Both services auto-start on boot (enabled via systemd).

> If you see `*** System restart required ***` on login, it means pending kernel/security
> updates need a reboot. Not urgent — schedule it when convenient.

---

## 6. Database Operations

### Connect to database

```bash
# Direct (local only, port 5432)
psql -h 127.0.0.1 -p 5432 -U neonomos -d juridicomotor

# Via PgBouncer (port 6432, what Vercel uses)
psql -h 127.0.0.1 -p 6432 -U neonomos -d juridicomotor
```

### Quick health check

```sql
-- Table row counts
SELECT 'articles' AS tbl, count(*) FROM articles
UNION ALL SELECT 'jurisprudence', count(*) FROM jurisprudence
UNION ALL SELECT 'legal_codes', count(*) FROM legal_codes
UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'source_documents', count(*) FROM source_documents;

-- Embedding coverage
SELECT count(*) AS with_embedding FROM articles WHERE embedding IS NOT NULL;
SELECT count(*) AS null_summary FROM articles WHERE summary IS NULL;

-- Active connections
SELECT count(*) FROM pg_stat_activity;

-- Recent scrape runs
SELECT code_id, status, articles_found, started_at, duration_seconds
FROM scrape_runs ORDER BY started_at DESC LIMIT 10;
```

### PgBouncer stats

```bash
psql -h 127.0.0.1 -p 6432 -U neonomos pgbouncer -c "SHOW POOLS;"
psql -h 127.0.0.1 -p 6432 -U neonomos pgbouncer -c "SHOW STATS;"
```

### Apply Prisma migrations

From your **local machine** (SSH tunnel):

```bash
# Terminal 1: open tunnel
ssh -L 5432:localhost:5432 neonomos@<HETZNER_IP>

# Terminal 2: run migration
DATABASE_URL="postgresql://neonomos:<PASSWORD>@localhost:5432/juridicomotor" npx prisma migrate deploy
```

### Rebuild HNSW indexes

After bulk inserts or if search is slow:

```bash
sudo -u postgres psql juridicomotor -c "
SET statement_timeout = 0;
SET maintenance_work_mem = '256MB';
REINDEX INDEX articles_embedding_idx;
REINDEX INDEX jurisprudence_embedding_idx;
"
```

---

## 7. Backups

### Manual backup

```bash
sudo /usr/local/bin/pg-backup.sh
```

### Check backup status

```bash
# Recent backups
ls -lh /var/backups/postgresql/

# Backup log
tail -10 /var/log/pg-backup.log
```

### Restore from backup

```bash
# Decompress and restore
gunzip -c /var/backups/postgresql/juridicomotor_YYYYMMDD_HHMMSS.sql.gz | \
  psql -h 127.0.0.1 -p 5432 -U neonomos -d juridicomotor
```

> Automated daily backup runs at 4am UTC via cron (14-day retention).

---

## 8. Monitoring & Disk

### Disk usage

```bash
df -h /var/lib/postgresql
du -sh /var/lib/postgresql/16/main/     # DB data
du -sh /var/backups/postgresql/          # Backups
du -sh /var/lib/postgresql/wal_archive/  # WAL archive
```

### Slow queries

```bash
# Queries taking > 1s are logged
sudo tail -50 /var/log/postgresql/postgresql-16-main.log
```

### System resources

```bash
htop                  # CPU/memory
free -h               # RAM summary
uptime                # Load averages
```

---

## 9. Long-Running Jobs (tmux)

Use `tmux` for jobs that must survive SSH disconnects:

```bash
# Create named session
tmux new -s scrape

# Run your command inside tmux
python3 -m src.cli run --jurisdiction bc 2>&1 | tee /tmp/scrape.log

# Detach: Ctrl+B, then D

# Reconnect later
tmux attach -t scrape

# List sessions
tmux ls

# Kill a session when done
tmux kill-session -t scrape
```

---

## 10. Deploying & Running Scraper Directly on Server

Running the scraper directly on Hetzner avoids SSH tunnel fragility and GitHub Actions
timeout limits. Your local machine is only needed to copy files — the job runs entirely
on the server and survives disconnects via tmux.

### Step 1: Copy scraper code (from local machine)

```bash
cd ~/luis/juridicomotor   # MUST be in project root
scp -r scraper/src/ neonomos@<HETZNER_IP>:/tmp/scraper/src/
scp scraper/pyproject.toml neonomos@<HETZNER_IP>:/tmp/scraper/

# Also sync config files (acronyms, code configs)
scp -r scraper/src/config/ neonomos@<HETZNER_IP>:/tmp/scraper/src/config/

# Sync scripts if needed
scp scripts/generate-summaries.py neonomos@<HETZNER_IP>:/tmp/scraper/
```

### Step 2: Set up venv on server (only needed after reboot — `/tmp` is cleared)

```bash
ssh neonomos@<HETZNER_IP>
python3 -m venv /tmp/scraper-env
source /tmp/scraper-env/bin/activate
cd /tmp/scraper
pip install -e ".[dev]"
```

> **Important**: The venv at `/tmp/scraper-env/` persists across SSH sessions but
> **not across reboots** (it's in `/tmp`). After a reboot, recreate it with the
> commands above. If you see `ModuleNotFoundError: No module named 'pydantic'`,
> the venv needs to be recreated.

### Step 3: Run inside tmux (survives disconnect)

```bash
# If no existing session:
tmux new -s scrape

# If session already exists ("duplicate session: scrape"):
tmux attach -t scrape
```

Inside tmux, activate venv and set env vars:

```bash
source /tmp/scraper-env/bin/activate
export DATABASE_URL="postgresql://neonomos:<PASSWORD>@localhost:5432/juridicomotor"
export OPENAI_API_KEY="sk-..."

# Run the scrape
cd /tmp/scraper
python3 -m src.cli run --jurisdiction bc --full
```

### Step 4: Detach and close your Mac

Press `Ctrl+B` then `D` to detach from tmux. The job keeps running on the server.
You can close your terminal, shut down your Mac — the process is unaffected.

Reconnect anytime:

```bash
ssh neonomos@<HETZNER_IP>
tmux attach -t scrape
```

### Updating a single file

```bash
# From local machine
scp scraper/src/parsers/pdf_extractor.py neonomos@<HETZNER_IP>:/tmp/scraper/src/parsers/
```

---

## 11. Weekly Cron (GitHub Actions)

The scraper also runs automatically via GitHub Actions every **Sunday at 6am UTC**.

- Workflow: `.github/workflows/scrape.yml`
- Connects via SSH tunnel to Hetzner
- SSH tunnel verified with `nc -zv` before scrape starts
- Per-jurisdiction retry (3 attempts with exponential backoff)
- Post-scrape SQL validation (article counts, failed runs)
- Generates reform notifications → delivers email alerts → retries DLQ failures
- Cleans up stale embedding cache entries

Required GitHub secrets: `HETZNER_SSH_KEY`, `HETZNER_HOST`, `DB_PASSWORD`, `OPENAI_API_KEY`, `APP_URL`, `SCRAPER_API_KEY`

### Direct server execution vs GitHub Actions

| Aspect | GitHub Actions (CI/CD) | Direct on Hetzner |
|--------|----------------------|-------------------|
| Trigger | Weekly cron + manual dispatch | Manual SSH |
| DB connection | SSH tunnel (fragile) | localhost (direct) |
| Timeout | 120 min GitHub limit | Unlimited (tmux) |
| Your Mac | Not needed | Only for `scp` + initial SSH |
| Best for | Weekly incremental scrapes | Full re-scrapes, bulk operations |

---

## Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| `connection refused` on 5432 | PostgreSQL down | `sudo systemctl restart postgresql` |
| `connection refused` on 6432 | PgBouncer down | `sudo systemctl restart pgbouncer` |
| Scraper hangs | HNSW index rebuild during insert | Wait — `statement_timeout = 0` is intentional |
| `*** System restart required ***` | Pending OS updates | `sudo reboot` when convenient |
| `/tmp/scraper-env` missing after reboot | `/tmp` cleared on reboot | Recreate venv (see section 10, step 2) |
| `ModuleNotFoundError: No module named 'pydantic'` | Venv not activated or lost after reboot | `source /tmp/scraper-env/bin/activate` — if missing, recreate venv (section 10, step 2) |
| `error: externally-managed-environment` | Running `pip install` outside venv | Activate venv first: `source /tmp/scraper-env/bin/activate` |
| `duplicate session: scrape` | tmux session already exists | `tmux attach -t scrape` instead of `tmux new` |
| `scp: stat local "scraper/src/": No such file or directory` | Running scp from wrong directory | `cd ~/luis/juridicomotor` first, then scp |
| `Too many connections` | PgBouncer pool exhausted | Check `SHOW POOLS;`, kill idle connections |
| Slow queries | Missing/stale HNSW index | `REINDEX INDEX articles_embedding_idx;` |
| Backup not running | Cron misconfigured | `sudo crontab -l` to verify |
