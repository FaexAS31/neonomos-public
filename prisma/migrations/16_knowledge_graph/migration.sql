-- Migration: 16_knowledge_graph
-- Knowledge Graph Foundation: legal_topics, legal_concepts, legal_guides, concept_articles, concept_jurisprudence
-- NOTE: All PKs and FKs use TEXT to match existing Prisma String @id convention

-- Legal Topics (hierarchical taxonomy)
CREATE TABLE "legal_topics" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "name" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "parent_id" TEXT,
    "practice_area" VARCHAR(50) NOT NULL,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "concept_count" INTEGER NOT NULL DEFAULT 0,
    "article_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "legal_topics_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_topics_slug_key" UNIQUE ("slug"),
    CONSTRAINT "legal_topics_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "legal_topics"("id") ON DELETE SET NULL
);

CREATE INDEX "legal_topics_parent_id_idx" ON "legal_topics"("parent_id");
CREATE INDEX "legal_topics_practice_area_idx" ON "legal_topics"("practice_area");
CREATE INDEX "legal_topics_slug_idx" ON "legal_topics"("slug");

-- Legal Concepts (extracted from articles by AI)
CREATE TABLE "legal_concepts" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "name" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(200) NOT NULL,
    "definition" TEXT NOT NULL,
    "embedding" vector(1536),
    "topic_id" TEXT,
    "practice_area" VARCHAR(50),
    "source_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "legal_concepts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_concepts_slug_key" UNIQUE ("slug"),
    CONSTRAINT "legal_concepts_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "legal_topics"("id") ON DELETE SET NULL
);

CREATE INDEX "legal_concepts_topic_id_idx" ON "legal_concepts"("topic_id");
CREATE INDEX "legal_concepts_practice_area_idx" ON "legal_concepts"("practice_area");
CREATE INDEX "legal_concepts_slug_idx" ON "legal_concepts"("slug");

-- Legal Guides (AI-generated topic summaries)
CREATE TABLE "legal_guides" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "topic_id" TEXT NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "slug" VARCHAR(300) NOT NULL,
    "content" TEXT NOT NULL,
    "sections" JSONB NOT NULL DEFAULT '[]',
    "article_count" INTEGER NOT NULL DEFAULT 0,
    "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "legal_guides_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "legal_guides_slug_key" UNIQUE ("slug"),
    CONSTRAINT "legal_guides_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "legal_topics"("id") ON DELETE CASCADE
);

CREATE INDEX "legal_guides_topic_id_idx" ON "legal_guides"("topic_id");
CREATE INDEX "legal_guides_slug_idx" ON "legal_guides"("slug");
CREATE INDEX "legal_guides_status_idx" ON "legal_guides"("status");

-- Concept ↔ Article junction table
CREATE TABLE "concept_articles" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "concept_id" TEXT NOT NULL,
    "article_id" TEXT NOT NULL,
    "relevance" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "context" TEXT,
    "discovery_method" VARCHAR(20) NOT NULL DEFAULT 'ai',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "concept_articles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "concept_articles_concept_id_article_id_key" UNIQUE ("concept_id", "article_id"),
    CONSTRAINT "concept_articles_concept_id_fkey" FOREIGN KEY ("concept_id") REFERENCES "legal_concepts"("id") ON DELETE CASCADE,
    CONSTRAINT "concept_articles_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE
);

CREATE INDEX "concept_articles_article_id_idx" ON "concept_articles"("article_id");
CREATE INDEX "concept_articles_concept_id_idx" ON "concept_articles"("concept_id");

-- Concept ↔ Jurisprudence junction table
CREATE TABLE "concept_jurisprudence" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "concept_id" TEXT NOT NULL,
    "jurisprudence_id" TEXT NOT NULL,
    "relevance" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "context" TEXT,
    "discovery_method" VARCHAR(20) NOT NULL DEFAULT 'ai',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "concept_jurisprudence_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "concept_jurisprudence_concept_id_jurisprudence_id_key" UNIQUE ("concept_id", "jurisprudence_id"),
    CONSTRAINT "concept_jurisprudence_concept_id_fkey" FOREIGN KEY ("concept_id") REFERENCES "legal_concepts"("id") ON DELETE CASCADE,
    CONSTRAINT "concept_jurisprudence_jurisprudence_id_fkey" FOREIGN KEY ("jurisprudence_id") REFERENCES "jurisprudence"("id") ON DELETE CASCADE
);

CREATE INDEX "concept_jurisprudence_jurisprudence_id_idx" ON "concept_jurisprudence"("jurisprudence_id");
CREATE INDEX "concept_jurisprudence_concept_id_idx" ON "concept_jurisprudence"("concept_id");

-- HNSW index for vector similarity search on articles
-- Enables fast approximate nearest neighbor search for semantic matching
CREATE INDEX "idx_articles_embedding_hnsw" ON "articles"
USING hnsw ("embedding" vector_cosine_ops)
WITH (m = 16, ef_construction = 200);
