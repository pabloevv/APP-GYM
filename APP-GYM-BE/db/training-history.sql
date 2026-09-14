-- Migration 9: durable exercise history; plan references are descriptive only.
DO $$
BEGIN
  PERFORM pg_advisory_xact_lock(73492009);
  IF EXISTS (SELECT 1 FROM schema_migrations WHERE version = 9) THEN RETURN; END IF;

  ALTER TABLE user_profiles ADD COLUMN athletic_goal varchar(30) NOT NULL DEFAULT 'none'
    CHECK (athletic_goal IN ('none', 'volleyball'));
  ALTER TABLE user_profiles ADD COLUMN reduce_body_fat boolean NOT NULL DEFAULT false;
  ALTER TABLE user_profiles ADD COLUMN available_equipment text[] NOT NULL DEFAULT '{}';
  ALTER TABLE user_profiles ADD COLUMN sport_days smallint[] NOT NULL DEFAULT '{}';
  ALTER TABLE user_app_state ADD COLUMN exercise_history_migrated boolean NOT NULL DEFAULT false;
  ALTER TABLE exercise_set_logs ADD COLUMN duration_seconds integer CHECK (duration_seconds BETWEEN 0 AND 86400);

  CREATE TABLE user_exercise_history (
    id bigserial PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    exercise_id uuid NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
    event_key text NOT NULL,
    source_plan_id text,
    source_day_id text,
    source_occurrence_id text,
    session_key text NOT NULL,
    set_number bigint NOT NULL CHECK (set_number > 0),
    actual_reps integer CHECK (actual_reps BETWEEN 0 AND 10000),
    weight numeric(7,2) CHECK (weight BETWEEN 0 AND 99999),
    weight_unit varchar(4) NOT NULL CHECK (weight_unit IN ('kg', 'lb')),
    rir smallint CHECK (rir BETWEEN 0 AND 10),
    seconds_per_rep numeric(6,2) CHECK (seconds_per_rep BETWEEN 0 AND 600),
    duration_seconds integer CHECK (duration_seconds BETWEEN 0 AND 86400),
    completed_at timestamptz NOT NULL,
    UNIQUE (user_id, event_key)
  );
  CREATE INDEX user_exercise_history_lookup_idx ON user_exercise_history(user_id, exercise_id, completed_at DESC, id DESC);

  -- Use the same JSON event key as the workspace writer, including ISO milliseconds.
  INSERT INTO user_exercise_history
    (user_id, exercise_id, event_key, source_plan_id, source_day_id, source_occurrence_id,
     session_key, set_number, actual_reps, weight, weight_unit, rir, seconds_per_rep, completed_at)
  SELECT s.user_id, r.exercise_id,
    json_build_array(d.plan_id, d.external_id, r.occurrence_key, l.set_number,
      to_char(l.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))::text,
    d.plan_id, d.external_id, r.occurrence_key,
    json_build_array(d.plan_id, d.external_id, r.occurrence_key)::text,
    l.set_number, l.actual_reps, l.weight, l.weight_unit, l.rir, l.seconds_per_rep, l.completed_at
  FROM exercise_set_logs l
  JOIN workout_sessions s ON s.id = l.workout_session_id
  JOIN routine_exercises r ON r.id = l.routine_exercise_id
  JOIN workout_sections ws ON ws.id = r.workout_section_id
  JOIN workout_days d ON d.id = ws.workout_day_id
  WHERE l.completed_at IS NOT NULL;

  INSERT INTO schema_migrations(version, description)
    VALUES (9, 'Athletic preferences and plan-independent user exercise history');
END $$;
