-- Migration 13: retain the routine/day context of completed training events.
DO $$
BEGIN
  PERFORM pg_advisory_xact_lock(73492013);
  IF EXISTS (SELECT 1 FROM schema_migrations WHERE version = 13) THEN RETURN; END IF;

  ALTER TABLE user_exercise_history ADD COLUMN workout_context jsonb NOT NULL DEFAULT '{}';

  -- Recover existing context only where the source routine is still available.
  -- Old records without a source remain in the complete exercise history.
  UPDATE user_exercise_history h SET workout_context = jsonb_strip_nulls(jsonb_build_object(
    'planName', p->>'name', 'day', d->'day', 'week', d->'week',
    'type', COALESCE(d->>'type', ''), 'phase', COALESCE(d->>'phase', ''),
    'sectionId', section->>'id', 'startedAt', NULLIF(h.session_key::jsonb->>3, ''),
    'muscles', COALESCE((SELECT jsonb_agg(DISTINCT muscle) FROM jsonb_array_elements(d->'sections') daily_section,
      LATERAL jsonb_array_elements(daily_section->'exercises') daily_exercise,
      LATERAL jsonb_array_elements(daily_exercise->'muscles') muscle WHERE daily_section->>'id' = 'main'), '[]'::jsonb)
  ))
  FROM user_app_state state,
    LATERAL jsonb_array_elements(state.payload->'plans') p,
    LATERAL jsonb_array_elements(p->'days') d,
    LATERAL jsonb_array_elements(d->'sections') section,
    LATERAL jsonb_array_elements(section->'exercises') exercise
  WHERE h.user_id = state.user_id AND h.source_plan_id = p->>'id'
    AND h.source_day_id = d->>'id' AND h.source_occurrence_id = exercise->>'id';

  INSERT INTO schema_migrations(version, description)
    VALUES (13, 'Routine and training-day context preserved with exercise history');
END $$;
