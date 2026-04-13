-- User follows: track which laws/articles a user is following for reform alerts
-- NOTE: Using TEXT for id/FK columns to match existing schema (created via prisma db push)
CREATE TABLE "user_follows" (
  "id"         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "user_id"    TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "code_id"    TEXT NOT NULL,
  "article_id" TEXT REFERENCES "articles"("id") ON DELETE CASCADE,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  UNIQUE("user_id", "code_id", "article_id")
);

CREATE INDEX "idx_follows_code" ON "user_follows"("code_id");
CREATE INDEX "idx_follows_user" ON "user_follows"("user_id");

-- Notifications: in-app notifications for reform alerts and system messages
CREATE TABLE "notifications" (
  "id"         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "user_id"    TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "type"       TEXT NOT NULL,
  "title"      TEXT NOT NULL,
  "body"       TEXT NOT NULL,
  "link"       TEXT,
  "read"       BOOLEAN NOT NULL DEFAULT false,
  "metadata"   JSONB,
  "created_at" TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX "idx_notifications_user" ON "notifications"("user_id", "read", "created_at" DESC);

-- User preferences: notification preferences (email alerts, frequency)
CREATE TABLE "user_preferences" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "user_id"         TEXT UNIQUE NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "email_alerts"    BOOLEAN NOT NULL DEFAULT true,
  "email_frequency" TEXT NOT NULL DEFAULT 'immediate',
  "created_at"      TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at"      TIMESTAMP NOT NULL DEFAULT now()
);
