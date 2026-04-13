-- Statement timeout as DB default (30s)
-- Note: ALTER DATABASE CURRENT not supported on Supabase; set via connection pool instead

-- Index for embedding cache TTL cleanup
CREATE INDEX IF NOT EXISTS idx_embedding_cache_created_at ON embedding_cache(created_at);

-- Fix ArticleVersion.valid_from for future inserts
ALTER TABLE article_versions ALTER COLUMN valid_from SET DEFAULT CURRENT_DATE;

-- SourceDocument cascade: allow deleting legal codes that have source documents
ALTER TABLE source_documents DROP CONSTRAINT IF EXISTS "source_documents_legal_code_id_fkey";
ALTER TABLE source_documents ADD CONSTRAINT "source_documents_legal_code_id_fkey"
  FOREIGN KEY (legal_code_id) REFERENCES legal_codes(id) ON DELETE CASCADE ON UPDATE CASCADE;
