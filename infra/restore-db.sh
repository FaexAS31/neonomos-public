#!/bin/bash
# Neonomos — Restore database from backup
# Usage: bash restore-db.sh <backup_file.dump>

set -euo pipefail

BACKUP_FILE="${1:?Usage: bash restore-db.sh <backup_file.dump>}"
DB_NAME="neonomos"

if [ ! -f "$BACKUP_FILE" ]; then
    echo "Error: File $BACKUP_FILE not found"
    exit 1
fi

echo "This will DROP and recreate database '$DB_NAME'"
read -p "Are you sure? (yes/no): " CONFIRM
if [ "$CONFIRM" != "yes" ]; then
    echo "Aborted."
    exit 0
fi

echo "Disconnecting active sessions..."
sudo -u postgres psql -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$DB_NAME' AND pid <> pg_backend_pid();" 2>/dev/null || true

echo "Dropping and recreating database..."
sudo -u postgres dropdb --if-exists "$DB_NAME"
sudo -u postgres createdb -O neonomos "$DB_NAME"

echo "Enabling extensions..."
sudo -u postgres psql -d "$DB_NAME" -c "CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS \"uuid-ossp\"; CREATE EXTENSION IF NOT EXISTS pg_trgm;"

echo "Restoring from $BACKUP_FILE..."
pg_restore -U postgres -d "$DB_NAME" --no-owner --role=neonomos "$BACKUP_FILE"

echo "Done. Verify:"
sudo -u postgres psql -d "$DB_NAME" -c "SELECT count(*) as articles FROM articles; SELECT count(*) as tesis FROM jurisprudence;"
