-- Add note_type column and make highlight-specific fields optional
ALTER TABLE "article_notes" ADD COLUMN "note_type" TEXT NOT NULL DEFAULT 'highlight';

-- Make selected_text, start_offset, end_offset nullable for general notes
ALTER TABLE "article_notes" ALTER COLUMN "selected_text" DROP NOT NULL;
ALTER TABLE "article_notes" ALTER COLUMN "start_offset" DROP NOT NULL;
ALTER TABLE "article_notes" ALTER COLUMN "end_offset" DROP NOT NULL;
