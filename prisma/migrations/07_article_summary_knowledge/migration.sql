-- Add summary (plain-language explanation) and knowledge_path (guided learning JSON) to articles
ALTER TABLE "articles" ADD COLUMN "summary" TEXT;
ALTER TABLE "articles" ADD COLUMN "knowledge_path" JSONB;
