BEGIN;
SELECT pg_advisory_xact_lock(814210);
CREATE TABLE IF NOT EXISTS user_nutrition (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  state jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(state) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO schema_migrations (version, description) VALUES (10, 'Private adaptive nutrition state and revision control') ON CONFLICT (version) DO NOTHING;
COMMIT;
