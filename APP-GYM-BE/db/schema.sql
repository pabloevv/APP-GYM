CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version integer PRIMARY KEY,
  description text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name varchar(150) NOT NULL CHECK (length(btrim(full_name)) >= 3),
  username citext NOT NULL UNIQUE CHECK (username::text ~ '^[A-Za-z0-9._-]{3,50}$'),
  password_hash text NOT NULL,
  role varchar(20) NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  user_agent varchar(500),
  ip_address inet
);
CREATE INDEX IF NOT EXISTS user_sessions_user_id_idx ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS user_sessions_expires_at_idx ON user_sessions(expires_at);

CREATE TABLE IF NOT EXISTS muscles (
  id smallserial PRIMARY KEY,
  code varchar(40) NOT NULL UNIQUE,
  display_name varchar(80) NOT NULL,
  anatomy_regions text[] NOT NULL DEFAULT '{}',
  description text
);

INSERT INTO muscles (code, display_name, anatomy_regions) VALUES
  ('chest', 'Pecho', ARRAY['chest']),
  ('back', 'Espalda', ARRAY['upper-back', 'lower-back', 'trapezius']),
  ('shoulders', 'Hombros', ARRAY['front-deltoids', 'back-deltoids']),
  ('biceps', 'Bíceps', ARRAY['biceps']),
  ('triceps', 'Tríceps', ARRAY['triceps']),
  ('quads', 'Cuádriceps', ARRAY['quadriceps']),
  ('hamstrings', 'Isquiotibiales', ARRAY['hamstring']),
  ('glutes', 'Glúteos', ARRAY['gluteal']),
  ('adductors', 'Aductores', ARRAY['adductor']),
  ('abductors', 'Abductores', ARRAY['abductors']),
  ('calves', 'Gemelos', ARRAY['calves']),
  ('abs', 'Abdomen', ARRAY['abs', 'obliques'])
ON CONFLICT (code) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  anatomy_regions = EXCLUDED.anatomy_regions;

CREATE TABLE IF NOT EXISTS exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_name varchar(180) NOT NULL,
  normalized_name varchar(180) NOT NULL UNIQUE,
  technique_explanation text,
  default_material text[] NOT NULL DEFAULT '{}',
  supports_weight boolean NOT NULL DEFAULT false,
  default_weight_unit varchar(4) NOT NULL DEFAULT 'kg' CHECK (default_weight_unit IN ('kg', 'lb')),
  estimated_minutes smallint NOT NULL DEFAULT 5 CHECK (estimated_minutes BETWEEN 1 AND 240),
  status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'archived')),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE exercises ADD COLUMN IF NOT EXISTS supports_weight boolean NOT NULL DEFAULT false;
ALTER TABLE exercises ADD COLUMN IF NOT EXISTS default_weight_unit varchar(4) NOT NULL DEFAULT 'kg';
CREATE INDEX IF NOT EXISTS exercises_canonical_name_idx ON exercises(canonical_name);
CREATE INDEX IF NOT EXISTS exercises_status_idx ON exercises(status);

CREATE TABLE IF NOT EXISTS exercise_aliases (
  id bigserial PRIMARY KEY,
  exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  alias varchar(180) NOT NULL,
  normalized_alias varchar(180) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exercise_aliases_exercise_id_idx ON exercise_aliases(exercise_id);

CREATE TABLE IF NOT EXISTS exercise_muscles (
  exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  muscle_id smallint NOT NULL REFERENCES muscles(id) ON DELETE RESTRICT,
  focus varchar(20) NOT NULL DEFAULT 'primary' CHECK (focus IN ('primary', 'secondary', 'stabilizer')),
  emphasis smallint NOT NULL DEFAULT 100 CHECK (emphasis BETWEEN 1 AND 100),
  PRIMARY KEY (exercise_id, muscle_id)
);

CREATE TABLE IF NOT EXISTS exercise_technique_steps (
  id bigserial PRIMARY KEY,
  exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position > 0),
  instruction text NOT NULL CHECK (length(btrim(instruction)) > 0),
  UNIQUE (exercise_id, position)
);

CREATE TABLE IF NOT EXISTS exercise_recommendations (
  id bigserial PRIMARY KEY,
  exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position > 0),
  recommendation text NOT NULL CHECK (length(btrim(recommendation)) > 0),
  UNIQUE (exercise_id, position)
);

CREATE TABLE IF NOT EXISTS drive_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_folder_id varchar(100) NOT NULL,
  root_folder_id varchar(100) NOT NULL,
  folder_name varchar(255) NOT NULL,
  normalized_name varchar(180) NOT NULL,
  orientation varchar(12) NOT NULL CHECK (orientation IN ('portrait', 'landscape')),
  exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
  web_url text NOT NULL,
  last_synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (drive_folder_id, orientation)
);
CREATE INDEX IF NOT EXISTS drive_folders_exercise_id_idx ON drive_folders(exercise_id);
CREATE INDEX IF NOT EXISTS drive_folders_normalized_name_idx ON drive_folders(normalized_name);

CREATE TABLE IF NOT EXISTS exercise_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  drive_folder_ref uuid REFERENCES drive_folders(id) ON DELETE SET NULL,
  drive_file_id varchar(100),
  label varchar(80) NOT NULL DEFAULT 'Frontal',
  orientation varchar(12) NOT NULL CHECK (orientation IN ('portrait', 'landscape')),
  source varchar(20) NOT NULL DEFAULT 'drive' CHECK (source IN ('drive', 'youtube', 'file')),
  url text NOT NULL CHECK (url ~ '^https?://'),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS exercise_videos_drive_file_id_uidx
  ON exercise_videos(drive_file_id) WHERE drive_file_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS exercise_videos_exercise_id_idx ON exercise_videos(exercise_id);

CREATE TABLE IF NOT EXISTS plans (
  id varchar(120) PRIMARY KEY,
  owner_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  name varchar(180) NOT NULL,
  description text NOT NULL DEFAULT '',
  category varchar(30) NOT NULL,
  source_file varchar(255),
  imported_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workout_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id varchar(120) NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  external_id varchar(180) NOT NULL,
  day_number integer NOT NULL CHECK (day_number > 0),
  week_number integer NOT NULL CHECK (week_number > 0),
  phase varchar(180) NOT NULL DEFAULT '',
  workout_type varchar(180) NOT NULL DEFAULT '',
  is_rest boolean NOT NULL DEFAULT false,
  estimated_minutes smallint NOT NULL DEFAULT 0 CHECK (estimated_minutes BETWEEN 0 AND 1440),
  duration_is_estimated boolean NOT NULL DEFAULT false,
  material text[] NOT NULL DEFAULT '{}',
  material_is_inferred boolean NOT NULL DEFAULT false,
  UNIQUE (plan_id, external_id),
  UNIQUE (plan_id, day_number)
);

CREATE TABLE IF NOT EXISTS workout_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_day_id uuid NOT NULL REFERENCES workout_days(id) ON DELETE CASCADE,
  section_key varchar(30) NOT NULL CHECK (section_key IN ('warmup', 'main', 'cardio', 'cooldown')),
  title varchar(120) NOT NULL,
  position smallint NOT NULL CHECK (position > 0),
  estimated_minutes smallint NOT NULL DEFAULT 0 CHECK (estimated_minutes BETWEEN 0 AND 1440),
  duration_is_estimated boolean NOT NULL DEFAULT false,
  UNIQUE (workout_day_id, section_key),
  UNIQUE (workout_day_id, position)
);

CREATE TABLE IF NOT EXISTS routine_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_section_id uuid NOT NULL REFERENCES workout_sections(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
  occurrence_key varchar(180) NOT NULL,
  position smallint NOT NULL CHECK (position > 0),
  sets smallint CHECK (sets BETWEEN 1 AND 100),
  reps varchar(100),
  target_weight numeric(7,2) CHECK (target_weight >= 0),
  weight_unit varchar(4) NOT NULL DEFAULT 'kg' CHECK (weight_unit IN ('kg', 'lb')),
  estimated_minutes smallint NOT NULL DEFAULT 5 CHECK (estimated_minutes BETWEEN 1 AND 240),
  duration_is_estimated boolean NOT NULL DEFAULT true,
  notes text,
  UNIQUE (workout_section_id, occurrence_key),
  UNIQUE (workout_section_id, position)
);
CREATE UNIQUE INDEX IF NOT EXISTS routine_exercises_occurrence_uidx
  ON routine_exercises(workout_section_id, occurrence_key);
ALTER TABLE routine_exercises ADD COLUMN IF NOT EXISTS target_weight numeric(7,2);
ALTER TABLE routine_exercises ADD COLUMN IF NOT EXISTS weight_unit varchar(4) NOT NULL DEFAULT 'kg';
ALTER TABLE routine_exercises DROP COLUMN IF EXISTS rest_seconds;
CREATE INDEX IF NOT EXISTS routine_exercises_exercise_id_idx ON routine_exercises(exercise_id);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  active_plan_id varchar(120) REFERENCES plans(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS day_progress (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  workout_day_id uuid NOT NULL REFERENCES workout_days(id) ON DELETE CASCADE,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, workout_day_id)
);

CREATE TABLE IF NOT EXISTS exercise_progress (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  routine_exercise_id uuid NOT NULL REFERENCES routine_exercises(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, routine_exercise_id)
);

CREATE TABLE IF NOT EXISTS workout_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  workout_day_id uuid NOT NULL REFERENCES workout_days(id) ON DELETE CASCADE,
  session_number integer NOT NULL DEFAULT 1 CHECK (session_number > 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  notes text,
  UNIQUE (user_id, workout_day_id, session_number)
);

CREATE TABLE IF NOT EXISTS exercise_set_logs (
  id bigserial PRIMARY KEY,
  workout_session_id uuid NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  routine_exercise_id uuid NOT NULL REFERENCES routine_exercises(id) ON DELETE CASCADE,
  set_number smallint NOT NULL CHECK (set_number > 0),
  actual_reps integer CHECK (actual_reps BETWEEN 0 AND 10000),
  weight numeric(7,2) CHECK (weight >= 0),
  weight_unit varchar(4) NOT NULL DEFAULT 'kg' CHECK (weight_unit IN ('kg', 'lb')),
  rir smallint CHECK (rir BETWEEN 0 AND 10),
  seconds_per_rep numeric(6,2) CHECK (seconds_per_rep >= 0 AND seconds_per_rep <= 600),
  completed_at timestamptz,
  notes varchar(500),
  UNIQUE (workout_session_id, routine_exercise_id, set_number)
);
ALTER TABLE exercise_set_logs ADD COLUMN IF NOT EXISTS rir smallint;
ALTER TABLE exercise_set_logs ADD COLUMN IF NOT EXISTS seconds_per_rep numeric(6,2);
CREATE INDEX IF NOT EXISTS exercise_set_logs_routine_exercise_idx
  ON exercise_set_logs(routine_exercise_id);

CREATE TABLE IF NOT EXISTS drive_sync_runs (
  id bigserial PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  folders_found integer NOT NULL DEFAULT 0,
  videos_found integer NOT NULL DEFAULT 0,
  exercises_created integer NOT NULL DEFAULT 0,
  status varchar(20) NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  detail jsonb NOT NULL DEFAULT '{}'
);

-- Compatibilidad temporal con la forma JSON consumida por el frontend actual.
-- Las relaciones normalizadas anteriores son las que garantizan las claves foráneas.
CREATE TABLE IF NOT EXISTS app_state (
  id smallint PRIMARY KEY CHECK (id = 1),
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO schema_migrations (version, description)
VALUES (1, 'Catálogo de ejercicios, anatomía, vídeos, usuarios y rutinas normalizadas')
ON CONFLICT (version) DO NOTHING;

INSERT INTO schema_migrations (version, description)
VALUES (2, 'Peso opcional, repeticiones reales, RIR y tiempo por repetición')
ON CONFLICT (version) DO NOTHING;

-- Keep the previous administrator's workspace and isolate all subsequent accounts.
CREATE TABLE IF NOT EXISTS user_app_state (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
DO $$
DECLARE legacy_user_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 3) THEN
    SELECT id INTO legacy_user_id FROM app_users WHERE role = 'admin' ORDER BY created_at, id LIMIT 1;
    IF legacy_user_id IS NOT NULL THEN
      INSERT INTO user_app_state (user_id, payload)
      SELECT legacy_user_id, payload FROM app_state WHERE id = 1
      ON CONFLICT (user_id) DO NOTHING;
      UPDATE plans SET owner_id = legacy_user_id WHERE owner_id IS NULL;
    END IF;
    INSERT INTO schema_migrations (version, description)
    VALUES (3, 'Private workspace for each account');
  END IF;
END $$;

-- Lift fixed exercise/series limits without changing existing routines or logs.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 4) THEN
    ALTER TABLE routine_exercises DROP CONSTRAINT IF EXISTS routine_exercises_sets_check;
    ALTER TABLE routine_exercises ALTER COLUMN sets TYPE bigint;
    ALTER TABLE routine_exercises ADD CONSTRAINT routine_exercises_sets_check CHECK (sets >= 0);
    ALTER TABLE routine_exercises ALTER COLUMN position TYPE bigint;
    ALTER TABLE exercise_set_logs ALTER COLUMN set_number TYPE bigint;
    ALTER TABLE workout_days DROP CONSTRAINT IF EXISTS workout_days_estimated_minutes_check;
    ALTER TABLE workout_days ALTER COLUMN estimated_minutes TYPE bigint;
    ALTER TABLE workout_days ADD CONSTRAINT workout_days_estimated_minutes_check CHECK (estimated_minutes >= 0);
    ALTER TABLE workout_sections DROP CONSTRAINT IF EXISTS workout_sections_estimated_minutes_check;
    ALTER TABLE workout_sections ALTER COLUMN estimated_minutes TYPE bigint;
    ALTER TABLE workout_sections ADD CONSTRAINT workout_sections_estimated_minutes_check CHECK (estimated_minutes >= 0);
    INSERT INTO schema_migrations (version, description)
    VALUES (4, 'Cantidades variables de ejercicios y series');
  END IF;
END $$;

-- Anatomical classifier schema. Seed/backfill runs transactionally in initializeMuscleData.
ALTER TABLE exercises ADD COLUMN IF NOT EXISTS muscle_assignment jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE exercise_muscles ADD COLUMN IF NOT EXISTS regions text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS anatomical_muscles (
  code varchar(60) PRIMARY KEY,
  display_name varchar(120) NOT NULL,
  svg_regions text[] NOT NULL
);
CREATE TABLE IF NOT EXISTS muscle_anatomy (
  muscle_id smallint NOT NULL REFERENCES muscles(id) ON DELETE RESTRICT,
  anatomy_code varchar(60) NOT NULL REFERENCES anatomical_muscles(code) ON DELETE RESTRICT,
  PRIMARY KEY (muscle_id, anatomy_code)
);

-- Migración 5: Perfil físico, disponibilidad semanal y lesiones por usuario
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  birth_date date,
  gender varchar(20) CHECK (gender IS NULL OR gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
  height_cm numeric(5,2) CHECK (height_cm IS NULL OR (height_cm >= 50.00 AND height_cm <= 260.00)),
  weight_kg numeric(5,2) CHECK (weight_kg IS NULL OR (weight_kg >= 20.00 AND weight_kg <= 500.00)),
  weight_unit varchar(4) NOT NULL DEFAULT 'kg' CHECK (weight_unit IN ('kg', 'lb')),
  training_days_per_week smallint NOT NULL DEFAULT 3 CHECK (training_days_per_week BETWEEN 1 AND 7),
  experience_level varchar(20) NOT NULL DEFAULT 'intermediate' CHECK (experience_level IN ('beginner', 'intermediate', 'advanced')),
  fitness_goal varchar(30) NOT NULL DEFAULT 'muscle' CHECK (fitness_goal IN ('recomposition', 'muscle', 'tone', 'weight-loss', 'home', 'strength', 'rehab')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE user_profiles DROP COLUMN IF EXISTS session_duration_minutes;
ALTER TABLE user_profiles DROP CONSTRAINT IF EXISTS user_profiles_fitness_goal_check;
ALTER TABLE user_profiles ADD CONSTRAINT user_profiles_fitness_goal_check CHECK (fitness_goal IN ('recomposition', 'muscle', 'tone', 'weight-loss', 'home', 'strength', 'rehab'));

CREATE TABLE IF NOT EXISTS user_injuries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  muscle_id smallint NOT NULL REFERENCES muscles(id) ON DELETE CASCADE,
  injury_name varchar(120) NOT NULL CHECK (length(btrim(injury_name)) > 0),
  severity varchar(20) NOT NULL DEFAULT 'moderate' CHECK (severity IN ('mild', 'moderate', 'severe')),
  status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'recovering', 'healed')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_injuries_user_id_idx ON user_injuries(user_id);
CREATE INDEX IF NOT EXISTS user_injuries_active_idx ON user_injuries(user_id) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS user_weight_logs (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  weight_kg numeric(5,2) NOT NULL CHECK (weight_kg >= 20.00 AND weight_kg <= 500.00),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_weight_logs_user_recorded_idx ON user_weight_logs(user_id, recorded_at DESC);

INSERT INTO schema_migrations (version, description)
VALUES (5, 'Perfil físico, disponibilidad semanal y control de lesiones por usuario')
ON CONFLICT (version) DO NOTHING;


-- Catalog categories and persisted automatic preparation sections.
ALTER TABLE exercises ADD COLUMN IF NOT EXISTS exercise_type varchar(20) NOT NULL DEFAULT 'main' CHECK (exercise_type IN ('warmup','main','cardio','cooldown'));
ALTER TABLE exercises ADD COLUMN IF NOT EXISTS exercise_type_source varchar(20) NOT NULL DEFAULT 'rule' CHECK (exercise_type_source IN ('manual','rule'));
ALTER TABLE exercises ADD COLUMN IF NOT EXISTS section_defaults jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE workout_sections ADD COLUMN IF NOT EXISTS generation jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS exercises_type_status_idx ON exercises(exercise_type,status);
