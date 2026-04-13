-- AlterTable: add delivery tracking to notifications
ALTER TABLE notifications ADD COLUMN delivered_at TIMESTAMPTZ;

-- Index for efficient undelivered notification queries
CREATE INDEX idx_notifications_undelivered ON notifications(user_id) WHERE delivered_at IS NULL;
