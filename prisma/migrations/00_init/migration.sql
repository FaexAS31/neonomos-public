-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Users table
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  trial_ends_at TIMESTAMP NOT NULL
);

-- Subscriptions table
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stripe_customer_id VARCHAR(255),
  stripe_subscription_id VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'trialing'
    CHECK (status IN ('trialing', 'active', 'past_due', 'canceled', 'expired')),
  current_period_end TIMESTAMP
);

-- Articles table
CREATE TABLE articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_id VARCHAR(50) NOT NULL,
  book VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  chapter VARCHAR(255) NOT NULL,
  article_num VARCHAR(20) NOT NULL,
  content TEXT NOT NULL,
  embedding vector(1536),
  hierarchy_path VARCHAR(500) NOT NULL,
  last_updated DATE
);

-- Article relations table
CREATE TABLE article_relations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  target_article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  relation_type VARCHAR(50) NOT NULL,
  context TEXT
);

-- Usage events table
CREATE TABLE usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type VARCHAR(50) NOT NULL,
  metadata JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Feedbacks table
CREATE TABLE feedbacks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id UUID REFERENCES articles(id) ON DELETE SET NULL,
  search_query TEXT,
  is_useful BOOLEAN NOT NULL,
  comment TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Indexes

-- No vector index for ~500 articles (brute force is more precise at this scale)
-- Will evaluate HNSW in Phase 2 if corpus exceeds 1,000 articles

-- Hierarchy navigation
CREATE INDEX idx_articles_hierarchy ON articles (code_id, hierarchy_path);

-- Relations by article
CREATE INDEX idx_relations_source ON article_relations (source_article_id);
CREATE INDEX idx_relations_target ON article_relations (target_article_id);

-- Events by user and date
CREATE INDEX idx_events_user ON usage_events (user_id, created_at DESC);
