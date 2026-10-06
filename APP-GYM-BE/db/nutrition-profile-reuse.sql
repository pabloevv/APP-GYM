BEGIN;
SELECT pg_advisory_xact_lock(814210);

-- Reuse the existing account profile. Never overwrite an existing measurement.
-- A reported age cannot establish a birth date, so no birth date is invented.
WITH legacy AS (
  SELECT user_id,
         COALESCE(state->'profile', state->'plan'->'profile') AS profile
    FROM user_nutrition
), measurements AS (
  SELECT user_id,
         CASE WHEN jsonb_typeof(profile->'heightCm') = 'number'
                   AND (profile->>'heightCm')::numeric BETWEEN 50 AND 260
              THEN (profile->>'heightCm')::numeric END AS height_cm,
         CASE WHEN jsonb_typeof(profile->'weightKg') = 'number'
                   AND (profile->>'weightKg')::numeric BETWEEN 20 AND 500
              THEN (profile->>'weightKg')::numeric END AS weight_kg
    FROM legacy
)
INSERT INTO user_profiles (user_id, height_cm, weight_kg)
SELECT user_id, height_cm, weight_kg FROM measurements
 WHERE height_cm IS NOT NULL OR weight_kg IS NOT NULL
ON CONFLICT (user_id) DO UPDATE SET
  height_cm = COALESCE(user_profiles.height_cm, EXCLUDED.height_cm),
  weight_kg = COALESCE(user_profiles.weight_kg, EXCLUDED.weight_kg),
  updated_at = now()
WHERE (user_profiles.height_cm IS NULL AND EXCLUDED.height_cm IS NOT NULL)
   OR (user_profiles.weight_kg IS NULL AND EXCLUDED.weight_kg IS NOT NULL);

-- Move daily measurements to the existing history; account history wins ties.
DO $$
DECLARE entry record;
        measurement_date date;
        measurement_weight numeric;
BEGIN
  FOR entry IN
    SELECT n.user_id, point
      FROM user_nutrition n
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(n.state->'weights') = 'array' THEN n.state->'weights' ELSE '[]'::jsonb END
      ) AS entries(point)
  LOOP
    IF jsonb_typeof(entry.point->'weightKg') <> 'number'
       OR COALESCE(entry.point->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
      CONTINUE;
    END IF;
    BEGIN
      measurement_date := (entry.point->>'date')::date;
      measurement_weight := (entry.point->>'weightKg')::numeric;
    EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_text_representation THEN
      CONTINUE;
    END;
    IF measurement_weight BETWEEN 20 AND 500 AND NOT EXISTS (
      SELECT 1 FROM user_weight_logs
       WHERE user_id = entry.user_id
         AND (recorded_at AT TIME ZONE 'America/Costa_Rica')::date = measurement_date
    ) THEN
      INSERT INTO user_weight_logs (user_id, weight_kg, recorded_at)
      VALUES (entry.user_id, measurement_weight,
              (measurement_date + interval '12 hours') AT TIME ZONE 'America/Costa_Rica');
    END IF;
  END LOOP;
END $$;

UPDATE user_nutrition
   SET state = CASE WHEN jsonb_typeof(state->'profile') = 'object'
                    THEN jsonb_set(state, '{profile}', (state->'profile') - ARRAY['age','heightCm','weightKg'])
                    ELSE state END;
UPDATE user_nutrition
   SET state = (state #- '{plan,profile}') - ARRAY['weights','bodyProfile','bodyProfileKey'];

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'user_nutrition'::regclass AND conname = 'user_nutrition_shared_profile_check') THEN
    ALTER TABLE user_nutrition ADD CONSTRAINT user_nutrition_shared_profile_check CHECK (
      NOT (COALESCE(state->'profile', '{}'::jsonb) ?| ARRAY['age','heightCm','weightKg'])
      AND NOT (state ?| ARRAY['weights','bodyProfile'])
      AND NOT (COALESCE(state->'plan', '{}'::jsonb) ? 'profile')
    );
  END IF;
END $$;

INSERT INTO schema_migrations (version, description)
VALUES (11, 'Nutrition reuses account profile and weight history without duplicate physical data')
ON CONFLICT (version) DO NOTHING;
COMMIT;
