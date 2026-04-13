-- Unique constraint on articles (required for upsert)
ALTER TABLE articles
  ADD CONSTRAINT uq_articles_code_article
  UNIQUE (code_id, article_num);

-- Content hash for change detection
ALTER TABLE articles
  ADD COLUMN content_hash VARCHAR(64);

-- Legal codes registry
CREATE TABLE legal_codes (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  jurisdiction VARCHAR(50) NOT NULL,
  code_type VARCHAR(50) NOT NULL,
  source_url TEXT NOT NULL,
  article_count INTEGER NOT NULL DEFAULT 0,
  last_scraped_at TIMESTAMPTZ,
  last_changed_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_legal_codes_jurisdiction ON legal_codes (jurisdiction);

-- Scrape runs (audit log)
CREATE TABLE scrape_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_id VARCHAR(50) NOT NULL REFERENCES legal_codes(id),
  status VARCHAR(20) NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'failed', 'partial')),
  source VARCHAR(50) NOT NULL,
  articles_found INTEGER NOT NULL DEFAULT 0,
  articles_inserted INTEGER NOT NULL DEFAULT 0,
  articles_updated INTEGER NOT NULL DEFAULT 0,
  articles_unchanged INTEGER NOT NULL DEFAULT 0,
  errors_count INTEGER NOT NULL DEFAULT 0,
  error_details JSONB,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  duration_seconds NUMERIC(10,2)
);

CREATE INDEX idx_scrape_runs_code ON scrape_runs (code_id, started_at DESC);

-- Article versions (change history)
CREATE TABLE article_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  scrape_run_id UUID NOT NULL REFERENCES scrape_runs(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  content_hash VARCHAR(64) NOT NULL,
  book VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  chapter VARCHAR(255) NOT NULL,
  changed_fields JSONB,
  version_number INTEGER NOT NULL DEFAULT 1,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_article_versions_article ON article_versions (article_id, version_number DESC);
CREATE INDEX idx_article_versions_run ON article_versions (scrape_run_id);
