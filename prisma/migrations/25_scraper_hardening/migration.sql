-- H2: Unique index on source_documents to prevent duplicate documents
-- under concurrent scrapes. Replaces SELECT-then-INSERT dedup with DB-level guarantee.
CREATE UNIQUE INDEX IF NOT EXISTS source_documents_legal_code_checksum_uniq
  ON source_documents(legal_code_id, checksum);

-- H7: Notification failures DLQ table for retry
-- Failed notifications are saved here instead of being silently discarded.
CREATE TABLE IF NOT EXISTS notification_failures (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_id       VARCHAR(50) NOT NULL REFERENCES legal_codes(id) ON DELETE CASCADE,
  article_num   VARCHAR(50),
  change_type   VARCHAR(20),
  error_message TEXT,
  retry_count   INT DEFAULT 0,
  next_retry_at TIMESTAMPTZ DEFAULT NOW() + INTERVAL '5 minutes',
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  resolved_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_notification_failures_pending
  ON notification_failures(next_retry_at) WHERE resolved_at IS NULL;

-- M9: Store ingestion report summary in scrape_runs metadata
-- Allows API access to report data without local JSON files
ALTER TABLE scrape_runs ADD COLUMN IF NOT EXISTS metadata JSONB;
