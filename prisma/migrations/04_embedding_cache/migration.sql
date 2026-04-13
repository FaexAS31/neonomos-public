-- Persistent embedding cache (survives serverless cold starts)
CREATE TABLE IF NOT EXISTS embedding_cache (
  query_hash TEXT PRIMARY KEY,
  embedding  vector(1536) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for TTL cleanup
CREATE INDEX idx_embedding_cache_created_at ON embedding_cache (created_at);
