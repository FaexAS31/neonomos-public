-- Migration 09: Jurisprudence (SCJN tesis) + CIDH cases + linking tables
-- Spec 003
-- NOTE: Using TEXT for id/FK columns to match existing schema (created via prisma db push)

-- SCJN tesis and jurisprudencia
CREATE TABLE "jurisprudence" (
  "id"                TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "registro_digital"  TEXT UNIQUE NOT NULL,
  "tipo"              TEXT NOT NULL,
  "epoca"             TEXT,
  "instancia"         TEXT,
  "materia"           TEXT[] DEFAULT '{}',
  "tesis_num"         TEXT,
  "rubro"             TEXT NOT NULL,
  "texto"             TEXT NOT NULL,
  "precedentes"       TEXT,
  "source_url"        TEXT,
  "content_hash"      TEXT,
  "embedding"         vector(1536),
  "scraped_at"        TIMESTAMP NOT NULL DEFAULT now(),
  "created_at"        TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at"        TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX idx_jurisprudence_tipo ON "jurisprudence"("tipo");
CREATE INDEX idx_jurisprudence_materia ON "jurisprudence" USING GIN("materia");
CREATE INDEX idx_jurisprudence_epoca ON "jurisprudence"("epoca");
CREATE INDEX idx_jurisprudence_instancia ON "jurisprudence"("instancia");
CREATE INDEX idx_jurisprudence_tesis_num ON "jurisprudence"("tesis_num");

-- CIDH cases (sentencias, opiniones consultivas, medidas provisionales)
CREATE TABLE "cidh_cases" (
  "id"            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "case_name"     TEXT UNIQUE NOT NULL,
  "case_number"   TEXT,
  "country"       TEXT,
  "decision_date" DATE,
  "case_type"     TEXT,
  "summary"       TEXT,
  "full_text"     TEXT NOT NULL,
  "source_url"    TEXT,
  "content_hash"  TEXT,
  "embedding"     vector(1536),
  "scraped_at"    TIMESTAMP NOT NULL DEFAULT now(),
  "created_at"    TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at"    TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX idx_cidh_country ON "cidh_cases"("country");
CREATE INDEX idx_cidh_case_type ON "cidh_cases"("case_type");
CREATE INDEX idx_cidh_date ON "cidh_cases"("decision_date");

-- Article-jurisprudence linking (article <-> tesis)
CREATE TABLE "article_jurisprudence" (
  "id"                TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "article_id"        TEXT NOT NULL REFERENCES "articles"("id") ON DELETE CASCADE,
  "jurisprudence_id"  TEXT NOT NULL REFERENCES "jurisprudence"("id") ON DELETE CASCADE,
  "relevance_score"   FLOAT DEFAULT 1.0,
  "discovery_method"  TEXT DEFAULT 'semantic',
  "context"           TEXT,
  "created_at"        TIMESTAMP NOT NULL DEFAULT now(),
  UNIQUE("article_id", "jurisprudence_id")
);

CREATE INDEX idx_aj_article ON "article_jurisprudence"("article_id");
CREATE INDEX idx_aj_jurisprudence ON "article_jurisprudence"("jurisprudence_id");

-- Article-CIDH linking (article <-> CIDH case)
CREATE TABLE "article_cidh" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "article_id"      TEXT NOT NULL REFERENCES "articles"("id") ON DELETE CASCADE,
  "cidh_case_id"    TEXT NOT NULL REFERENCES "cidh_cases"("id") ON DELETE CASCADE,
  "relevance_score" FLOAT DEFAULT 1.0,
  "discovery_method" TEXT DEFAULT 'semantic',
  "context"         TEXT,
  "created_at"      TIMESTAMP NOT NULL DEFAULT now(),
  UNIQUE("article_id", "cidh_case_id")
);

CREATE INDEX idx_ac_article ON "article_cidh"("article_id");
CREATE INDEX idx_ac_cidh ON "article_cidh"("cidh_case_id");
