-- Add practice_areas column to user_preferences
ALTER TABLE "user_preferences" ADD COLUMN "practice_areas" TEXT[] DEFAULT '{}';
