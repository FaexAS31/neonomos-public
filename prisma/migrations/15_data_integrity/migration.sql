-- Migration 15: Data integrity constraints, traceability, jurisprudence versioning
--
-- Audit findings addressed:
--   L4  — Jurisprudence has no versioning
--   L9  — No CHECK constraints
--   G1  — No per-article source URL
--   G2  — No last_verified_at timestamp
--   M1  — No empty content validation
--   M5  — Unconstrained relation_type
--   B1  — No HNSW index on embeddings
--
-- NOTE: This migration is fully idempotent (safe to re-run after partial application).

-- ============================================================
-- 1. Traceability columns on articles
-- ============================================================

ALTER TABLE "articles" ADD COLUMN IF NOT EXISTS "source_url" TEXT;
ALTER TABLE "articles" ADD COLUMN IF NOT EXISTS "source_page_num" INT;
ALTER TABLE "articles" ADD COLUMN IF NOT EXISTS "last_verified_at" TIMESTAMPTZ DEFAULT now();

-- Backfill last_verified_at from last_updated
UPDATE "articles" SET "last_verified_at" = COALESCE("last_updated", now())
WHERE "last_verified_at" IS NULL;

-- ============================================================
-- 2. Traceability columns on jurisprudence and cidh_cases
-- ============================================================

ALTER TABLE "jurisprudence" ADD COLUMN IF NOT EXISTS "last_verified_at" TIMESTAMPTZ DEFAULT now();
ALTER TABLE "cidh_cases" ADD COLUMN IF NOT EXISTS "last_verified_at" TIMESTAMPTZ DEFAULT now();

UPDATE "jurisprudence" SET "last_verified_at" = COALESCE("scraped_at", now())
WHERE "last_verified_at" IS NULL;

UPDATE "cidh_cases" SET "last_verified_at" = COALESCE("scraped_at", now())
WHERE "last_verified_at" IS NULL;

-- ============================================================
-- 3. CHECK constraints — data validation at DB level
--    Wrapped in DO blocks for idempotency (skip if already exists)
-- ============================================================

-- Articles: content must not be empty
DO $$ BEGIN
  ALTER TABLE "articles" ADD CONSTRAINT "articles_content_not_empty"
    CHECK (length(trim(content)) > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Scrape runs: status must be one of known values
DO $$ BEGIN
  ALTER TABLE "scrape_runs" ADD CONSTRAINT "scrape_runs_status_valid"
    CHECK (status IN ('running', 'completed', 'failed'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Jurisprudence: tipo must be known value
DO $$ BEGIN
  ALTER TABLE "jurisprudence" ADD CONSTRAINT "jurisprudence_tipo_valid"
    CHECK (tipo IN ('jurisprudencia', 'tesis_aislada'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CIDH cases: case_type must be known value (nullable for unknown)
DO $$ BEGIN
  ALTER TABLE "cidh_cases" ADD CONSTRAINT "cidh_cases_case_type_valid"
    CHECK (case_type IS NULL OR case_type IN (
      'sentencia', 'opinion_consultiva', 'medidas_provisionales',
      'supervision_cumplimiento', 'interpretacion_sentencia'
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Article relations: relation_type must be known value
DO $$ BEGIN
  ALTER TABLE "article_relations" ADD CONSTRAINT "article_relations_type_valid"
    CHECK (relation_type IN (
      'referencia', 'reforma', 'deroga', 'interpreta', 'cita', 'complementa'
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- 4. Jurisprudence versioning table
-- ============================================================

-- NOTE: jurisprudence.id is TEXT (not UUID) per migration 09
CREATE TABLE IF NOT EXISTS "jurisprudence_versions" (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "jurisprudence_id" TEXT NOT NULL REFERENCES "jurisprudence"("id") ON DELETE CASCADE,
  "content_hash" TEXT NOT NULL,
  "rubro" TEXT NOT NULL,
  "texto" TEXT NOT NULL,
  "precedentes" TEXT,
  "changed_fields" JSONB,
  "version_number" INT NOT NULL DEFAULT 1,
  "detected_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_juris_versions_juris_id" ON "jurisprudence_versions" ("jurisprudence_id", "version_number" DESC);

-- ============================================================
-- 5. HNSW index for approximate nearest neighbor search
-- ============================================================

CREATE INDEX IF NOT EXISTS "articles_embedding_hnsw"
  ON "articles" USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- ============================================================
-- 6. Index on new traceability columns
-- ============================================================

CREATE INDEX IF NOT EXISTS "idx_articles_last_verified" ON "articles" ("last_verified_at");
CREATE INDEX IF NOT EXISTS "idx_jurisprudence_last_verified" ON "jurisprudence" ("last_verified_at");
CREATE INDEX IF NOT EXISTS "idx_cidh_last_verified" ON "cidh_cases" ("last_verified_at");
