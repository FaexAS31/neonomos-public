-- Add is_default column to expedientes
ALTER TABLE "expedientes" ADD COLUMN "is_default" BOOLEAN NOT NULL DEFAULT false;

-- Create partial unique index: only one default per user
CREATE UNIQUE INDEX "expedientes_user_default_unique"
  ON "expedientes" ("user_id")
  WHERE "is_default" = true;
