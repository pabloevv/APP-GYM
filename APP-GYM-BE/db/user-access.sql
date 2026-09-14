-- Versioned and safe to re-run. is_active is membership in the access whitelist.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM schema_migrations WHERE version = 8) THEN RETURN; END IF;
  LOCK TABLE app_users IN EXCLUSIVE MODE;
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 8) THEN
    ALTER TABLE app_users DROP CONSTRAINT IF EXISTS app_users_role_check;
    UPDATE app_users SET role = 'user' WHERE role = 'member';
    ALTER TABLE app_users ALTER COLUMN role SET DEFAULT 'user';
    ALTER TABLE app_users ADD CONSTRAINT app_users_role_check CHECK (role IN ('admin', 'user'));
    ALTER TABLE app_users ALTER COLUMN is_active SET DEFAULT false;
    -- Preserve existing access, sessions, password hashes and personal data.
    -- Only future registrations default to outside the whitelist.
    INSERT INTO schema_migrations (version, description) VALUES (8, 'Roles user/admin y whitelist de acceso');
  END IF;
END $$;
