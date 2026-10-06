-- Migration 12: cardio is an independently ordered workout section.
DO $$
BEGIN
  PERFORM pg_advisory_xact_lock(73492012);
  IF EXISTS (SELECT 1 FROM schema_migrations WHERE version = 12) THEN RETURN; END IF;

  ALTER TABLE workout_sections DROP CONSTRAINT IF EXISTS workout_sections_section_key_check;
  ALTER TABLE workout_sections ADD CONSTRAINT workout_sections_section_key_check
    CHECK (section_key IN ('warmup', 'main', 'cardio', 'cooldown'));
  ALTER TABLE exercises DROP CONSTRAINT IF EXISTS exercises_exercise_type_check;
  ALTER TABLE exercises ADD CONSTRAINT exercises_exercise_type_check
    CHECK (exercise_type IN ('warmup', 'main', 'cardio', 'cooldown'));

  INSERT INTO schema_migrations (version, description)
    VALUES (12, 'Cardio como sección independiente y ordenable');
END $$;
