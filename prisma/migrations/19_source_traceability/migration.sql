-- Migration: 19_source_traceability
-- Adds source document storage, temporal versioning, and verification status

-- A. New table: source_documents
CREATE TABLE source_documents (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
    source_url TEXT NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    checksum VARCHAR(64) NOT NULL,
    raw_content BYTEA NOT NULL,
    source_type VARCHAR(10) NOT NULL DEFAULT 'html',
    content_size INT NOT NULL DEFAULT 0,
    legal_code_id VARCHAR(50) NOT NULL REFERENCES legal_codes(id) ON DELETE RESTRICT,
    scrape_run_id TEXT NOT NULL REFERENCES scrape_runs(id) ON DELETE CASCADE
);

CREATE INDEX idx_source_documents_legal_code_id ON source_documents(legal_code_id);
CREATE INDEX idx_source_documents_checksum ON source_documents(checksum);
CREATE INDEX idx_source_documents_fetched_at ON source_documents(fetched_at DESC);

-- B. New columns on articles
ALTER TABLE articles ADD COLUMN source_document_id TEXT REFERENCES source_documents(id) ON DELETE SET NULL;
ALTER TABLE articles ADD COLUMN source_fragment TEXT;
ALTER TABLE articles ADD COLUMN verification_status VARCHAR(20) DEFAULT 'verified';

ALTER TABLE articles ADD CONSTRAINT chk_verification_status
    CHECK (verification_status IN ('verified', 'unverified', 'stale', 'mismatch'));

CREATE INDEX idx_articles_source_document_id ON articles(source_document_id);

-- C. New columns on article_versions
ALTER TABLE article_versions ADD COLUMN source_document_id TEXT REFERENCES source_documents(id) ON DELETE SET NULL;
ALTER TABLE article_versions ADD COLUMN valid_from DATE;
ALTER TABLE article_versions ADD COLUMN valid_to DATE;

CREATE INDEX idx_article_versions_source_document_id ON article_versions(source_document_id);

-- D. New column on legal_codes
ALTER TABLE legal_codes ADD COLUMN source_priority INT DEFAULT 1;

-- E. Backfill: set valid_from from detected_at for existing versions
UPDATE article_versions SET valid_from = detected_at::date WHERE valid_from IS NULL;

-- Set valid_to for non-latest versions using window function
WITH ranked AS (
    SELECT
        id,
        LEAD(valid_from) OVER (
            PARTITION BY article_id ORDER BY version_number
        ) AS next_valid_from
    FROM article_versions
)
UPDATE article_versions av
SET valid_to = ranked.next_valid_from
FROM ranked
WHERE av.id = ranked.id AND ranked.next_valid_from IS NOT NULL;
