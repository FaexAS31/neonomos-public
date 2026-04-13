-- Full-text search: add tsvector columns + GIN indexes + auto-update triggers
-- Weight strategy for articles: A=article_num, B=title, C=chapter, D=content

-- ============================================================
-- 1. Articles
-- ============================================================

ALTER TABLE "articles" ADD COLUMN "search_vector" tsvector;

-- Backfill existing rows
UPDATE "articles"
SET "search_vector" =
  setweight(to_tsvector('spanish', coalesce("article_num", '')), 'A') ||
  setweight(to_tsvector('spanish', coalesce("title", '')), 'B') ||
  setweight(to_tsvector('spanish', coalesce("chapter", '')), 'C') ||
  setweight(to_tsvector('spanish', coalesce("content", '')), 'D');

-- GIN index for fast full-text search
CREATE INDEX "articles_search_vector_idx" ON "articles" USING GIN ("search_vector");

-- Auto-update trigger on INSERT or UPDATE
CREATE OR REPLACE FUNCTION articles_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('spanish', coalesce(NEW.article_num, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(NEW.title, '')), 'B') ||
    setweight(to_tsvector('spanish', coalesce(NEW.chapter, '')), 'C') ||
    setweight(to_tsvector('spanish', coalesce(NEW.content, '')), 'D');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER articles_search_vector_trigger
  BEFORE INSERT OR UPDATE OF "article_num", "title", "chapter", "content"
  ON "articles"
  FOR EACH ROW
  EXECUTE FUNCTION articles_search_vector_update();

-- ============================================================
-- 2. Jurisprudence (tesis SCJN)
-- ============================================================

ALTER TABLE "jurisprudence" ADD COLUMN "search_vector" tsvector;

UPDATE "jurisprudence"
SET "search_vector" =
  setweight(to_tsvector('spanish', coalesce("tesis_num", '')), 'A') ||
  setweight(to_tsvector('spanish', coalesce("rubro", '')), 'B') ||
  setweight(to_tsvector('spanish', coalesce("texto", '')), 'D');

CREATE INDEX "jurisprudence_search_vector_idx" ON "jurisprudence" USING GIN ("search_vector");

CREATE OR REPLACE FUNCTION jurisprudence_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('spanish', coalesce(NEW.tesis_num, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(NEW.rubro, '')), 'B') ||
    setweight(to_tsvector('spanish', coalesce(NEW.texto, '')), 'D');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER jurisprudence_search_vector_trigger
  BEFORE INSERT OR UPDATE OF "tesis_num", "rubro", "texto"
  ON "jurisprudence"
  FOR EACH ROW
  EXECUTE FUNCTION jurisprudence_search_vector_update();

-- ============================================================
-- 3. CIDH Cases
-- ============================================================

ALTER TABLE "cidh_cases" ADD COLUMN "search_vector" tsvector;

UPDATE "cidh_cases"
SET "search_vector" =
  setweight(to_tsvector('spanish', coalesce("case_name", '')), 'A') ||
  setweight(to_tsvector('spanish', coalesce("summary", '')), 'B') ||
  setweight(to_tsvector('spanish', coalesce("full_text", '')), 'D');

CREATE INDEX "cidh_cases_search_vector_idx" ON "cidh_cases" USING GIN ("search_vector");

CREATE OR REPLACE FUNCTION cidh_cases_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('spanish', coalesce(NEW.case_name, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(NEW.summary, '')), 'B') ||
    setweight(to_tsvector('spanish', coalesce(NEW.full_text, '')), 'D');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER cidh_cases_search_vector_trigger
  BEFORE INSERT OR UPDATE OF "case_name", "summary", "full_text"
  ON "cidh_cases"
  FOR EACH ROW
  EXECUTE FUNCTION cidh_cases_search_vector_update();
