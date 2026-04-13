-- Migration 12: Add formal FK constraints for string references
-- Fixes orphan risk on Article.codeId, ReformDecree.codeId, UserFollow.codeId

-- Safety check: abort if orphaned articles exist
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM articles a
    LEFT JOIN legal_codes lc ON a.code_id = lc.id
    WHERE lc.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Orphaned articles detected — clean up before applying FK constraint';
  END IF;
END $$;

-- Safety check: abort if orphaned reform decrees exist
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM reform_decrees rd
    LEFT JOIN legal_codes lc ON rd.code_id = lc.id
    WHERE lc.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Orphaned reform_decrees detected — clean up before applying FK constraint';
  END IF;
END $$;

-- Safety check: abort if orphaned user follows exist
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM user_follows uf
    LEFT JOIN legal_codes lc ON uf.code_id = lc.id
    WHERE lc.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Orphaned user_follows detected — clean up before applying FK constraint';
  END IF;
END $$;

-- Article.codeId → LegalCode.id (RESTRICT: never delete a code with articles)
ALTER TABLE articles
  ADD CONSTRAINT fk_articles_legal_code
  FOREIGN KEY (code_id) REFERENCES legal_codes(id)
  ON DELETE RESTRICT;

-- ReformDecree.codeId → LegalCode.id (RESTRICT: never delete a code with decrees)
ALTER TABLE reform_decrees
  ADD CONSTRAINT fk_reform_decrees_legal_code
  FOREIGN KEY (code_id) REFERENCES legal_codes(id)
  ON DELETE RESTRICT;

-- UserFollow.codeId → LegalCode.id (CASCADE: if code deleted, clean up follows)
ALTER TABLE user_follows
  ADD CONSTRAINT fk_user_follows_legal_code
  FOREIGN KEY (code_id) REFERENCES legal_codes(id)
  ON DELETE CASCADE;
