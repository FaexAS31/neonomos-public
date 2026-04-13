-- Make password_hash optional for OAuth users (Google, Apple)
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
