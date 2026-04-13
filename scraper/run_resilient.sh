#!/bin/bash
# Resilient full data activation — runs ALL scraping + embedding + summaries.
# Retries on failure, skips completed items via ON CONFLICT + content_hash.
#
# Usage: ./run_resilient.sh
#
# Steps:
#   1. BC state laws (164 leyes)
#   2. Federal laws (317 leyes)
#   3. SJF jurisprudence (~310K tesis)
#   4. Jurisprudence embeddings + linking to articles
#   5. Article summaries (GPT-4o-mini)

set -u

MAX_RETRIES=10
RETRY_DELAY=30
LOG_FILE="scrape_full_$(date +%Y%m%d_%H%M%S).log"
SCRAPER_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRAPER_DIR")"

log() {
    echo "$(date '+%H:%M:%S') | $1" | tee -a "$LOG_FILE"
}

run_with_retry() {
    local label="$1"
    shift
    local attempt=1

    while [ $attempt -le $MAX_RETRIES ]; do
        log "[$label] Attempt $attempt/$MAX_RETRIES"

        cd "$SCRAPER_DIR"
        eval "$@" 2>&1 | tee -a "$LOG_FILE"
        EXIT_CODE=${PIPESTATUS[0]}

        if [ $EXIT_CODE -eq 0 ]; then
            log "[$label] SUCCESS on attempt $attempt"
            return 0
        fi

        # Exponential backoff with jitter: base_delay * 2^(attempt-1) + random 0-15s
        local backoff=$(( RETRY_DELAY * (2 ** (attempt - 1)) ))
        local jitter=$(( RANDOM % 16 ))
        local delay=$(( backoff + jitter ))
        # Cap at 10 minutes
        if [ $delay -gt 600 ]; then
            delay=600
        fi

        log "[$label] FAILED (exit $EXIT_CODE) — retrying in ${delay}s (backoff=${backoff}s + jitter=${jitter}s)..."
        sleep $delay
        attempt=$((attempt + 1))
    done

    log "[$label] GAVE UP after $MAX_RETRIES attempts"
    return 1
}

echo ""
log "=========================================="
log "  NEONOMOS FULL DATA ACTIVATION"
log "  Log: $LOG_FILE"
log "=========================================="
echo ""

# Pre-step: Drop HNSW indexes for fast bulk insert (rebuilt at end)
log "PRE-STEP: Dropping HNSW indexes for bulk load speedup..."
python3 -c "
import asyncio, psycopg, os
async def drop():
    async with await psycopg.AsyncConnection.connect(os.environ['DATABASE_URL']) as c:
        await c.execute('SET statement_timeout = 0')
        await c.execute('DROP INDEX IF EXISTS articles_embedding_idx')
        await c.execute('DROP INDEX IF EXISTS jurisprudence_embedding_idx')
        await c.execute('DROP INDEX IF EXISTS cidh_cases_embedding_idx')
        await c.commit()
        print('HNSW indexes dropped')
asyncio.run(drop())
" 2>&1 | tee -a "$LOG_FILE"

# Step 1: BC state laws
log "STEP 1/5: Legislacion BC (164 leyes)"
run_with_retry "BC" "python3 -m src.cli run --jurisdiction bc --full"

# Step 2: Federal laws
log "STEP 2/5: Legislacion Federal (317 leyes)"
run_with_retry "Federal" "python3 -m src.cli run --jurisdiction federal --full"

# Step 3: SJF jurisprudence
log "STEP 3/5: Jurisprudencia SJF (~310K tesis)"
run_with_retry "SJF" "python3 -m src.cli sjf --materias Penal,Civil,Constitucional,Laboral,Administrativa --max-tesis 999999"

# Step 4: Jurisprudence embeddings + linking
log "STEP 4/5: Embeddings de jurisprudencia + linking a articulos"
run_with_retry "Link-Juris" "python3 -m src.cli link-juris --generate-embeddings --threshold 0.70 --top-k 5"

# Step 5: Article summaries
log "STEP 5/5: Summaries de articulos (GPT-4o-mini)"
run_with_retry "Summaries" "python3 $PROJECT_DIR/scripts/generate-summaries.py --limit=999999"

# Post-step: Rebuild HNSW indexes
log "POST-STEP: Rebuilding HNSW indexes (this takes a few minutes)..."
python3 -c "
import asyncio, psycopg, os
async def rebuild():
    async with await psycopg.AsyncConnection.connect(os.environ['DATABASE_URL']) as c:
        await c.execute('SET statement_timeout = 0')
        await c.execute('SET maintenance_work_mem = \"256MB\"')
        print('Creating articles HNSW index...')
        await c.execute('CREATE INDEX IF NOT EXISTS articles_embedding_idx ON articles USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64)')
        print('Creating jurisprudence HNSW index...')
        await c.execute('CREATE INDEX IF NOT EXISTS jurisprudence_embedding_idx ON jurisprudence USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64)')
        print('Creating cidh_cases HNSW index...')
        await c.execute('CREATE INDEX IF NOT EXISTS cidh_cases_embedding_idx ON cidh_cases USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64)')
        await c.commit()
        print('HNSW indexes rebuilt')
asyncio.run(rebuild())
" 2>&1 | tee -a "$LOG_FILE"

# Summary
echo ""
log "=========================================="
log "  COMPLETE"
log "=========================================="
log "Leyes completadas: $(grep -c 'upsert_complete' "$LOG_FILE" 2>/dev/null || echo 0)"
log "Leyes fallidas:    $(grep -c 'pipeline_failed' "$LOG_FILE" 2>/dev/null || echo 0)"
log "Tesis procesadas:  $(grep -c 'sjf_batch_complete' "$LOG_FILE" 2>/dev/null || echo 0) batches"
log "Log completo:      $LOG_FILE"
