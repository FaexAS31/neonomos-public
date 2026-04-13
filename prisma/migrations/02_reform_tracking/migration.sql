-- Reform decrees registry
CREATE TABLE reform_decrees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_id VARCHAR(50) NOT NULL REFERENCES legal_codes(id),
  decree_number VARCHAR(100),
  publish_date DATE NOT NULL,
  effective_date DATE,
  source_url TEXT,
  description TEXT,
  official_gazette VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_reform_decrees_code_date ON reform_decrees (code_id, publish_date DESC);

-- Decreto ↔ Artículo junction
CREATE TABLE decree_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decree_id UUID NOT NULL REFERENCES reform_decrees(id) ON DELETE CASCADE,
  article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  change_type VARCHAR(20) NOT NULL CHECK (change_type IN ('added','modified','repealed')),
  UNIQUE(decree_id, article_id)
);

-- Add effective_date + decree_id to article_versions
ALTER TABLE article_versions ADD COLUMN effective_date DATE;
ALTER TABLE article_versions ADD COLUMN decree_id UUID REFERENCES reform_decrees(id);
CREATE INDEX idx_article_versions_decree ON article_versions (decree_id);
