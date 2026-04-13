-- CreateTable: cached AI explanations for articles
CREATE TABLE article_explanations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  mode VARCHAR(20) NOT NULL,
  content TEXT NOT NULL,
  model VARCHAR(50) NOT NULL,
  token_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(article_id, mode)
);

CREATE INDEX idx_article_explanations_article ON article_explanations(article_id);
