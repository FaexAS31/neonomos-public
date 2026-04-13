-- Add doctrine citation fields to article_notes
ALTER TABLE "article_notes" ADD COLUMN "doctrine_author" TEXT;
ALTER TABLE "article_notes" ADD COLUMN "doctrine_work" TEXT;
ALTER TABLE "article_notes" ADD COLUMN "doctrine_page" TEXT;
