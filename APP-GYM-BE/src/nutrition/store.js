import { readFile } from 'node:fs/promises';
import { ensureSchema, getPool, withTransaction } from '../config/database.js';
import { NutritionError } from './profile.js';
import { nutritionStateForStorage, profileTimeZone } from './shared-profile.js';

let schemaPromise;
async function ensureNutritionSchema() {
  await ensureSchema();
  if (!schemaPromise) schemaPromise = (async () => {
    const result = await getPool().query('SELECT version FROM schema_migrations WHERE version IN (10, 11)');
    const applied = new Set(result.rows.map(row => row.version));
    for (const [version, file] of [[10, 'nutrition.sql'], [11, 'nutrition-profile-reuse.sql']]) {
      if (!applied.has(version)) await getPool().query(await readFile(new URL(`../../db/${file}`, import.meta.url), 'utf8'));
    }
  })().catch(error => { schemaPromise = undefined; throw error; });
  await schemaPromise;
}

async function readRow(client, userId) {
  const { rows } = await client.query(
    `SELECT COALESCE(n.revision, 0) AS revision, COALESCE(n.state, '{}'::jsonb) AS state,
            p.birth_date::text AS birth_date, p.height_cm, p.weight_kg
       FROM (SELECT $1::uuid AS user_id) account
       LEFT JOIN user_nutrition n USING (user_id)
       LEFT JOIN user_profiles p USING (user_id)`, [userId],
  );
  const history = await client.query(
    `SELECT DISTINCT ON ((recorded_at AT TIME ZONE $2)::date)
            ((recorded_at AT TIME ZONE $2)::date)::text AS date, weight_kg
       FROM user_weight_logs WHERE user_id = $1
      ORDER BY (recorded_at AT TIME ZONE $2)::date DESC, recorded_at DESC, id DESC
      LIMIT 365`, [userId, profileTimeZone],
  );
  const row = rows[0];
  return {
    revision: row.revision, state: row.state,
    bodyProfile: {
      birthDate: row.birth_date,
      heightCm: row.height_cm == null ? null : Number(row.height_cm),
      weightKg: row.weight_kg == null ? null : Number(row.weight_kg),
    },
    weights: history.rows.reverse().map(point => ({ date: point.date, weightKg: Number(point.weight_kg) })),
  };
}

async function recordWeight(client, userId, point) {
  const existing = await client.query(
    `SELECT id FROM user_weight_logs
      WHERE user_id = $1 AND (recorded_at AT TIME ZONE $3)::date = $2::date
      ORDER BY recorded_at DESC, id DESC LIMIT 1 FOR UPDATE`, [userId, point.date, profileTimeZone],
  );
  if (existing.rows[0]) {
    await client.query('UPDATE user_weight_logs SET weight_kg = $2 WHERE id = $1', [existing.rows[0].id, point.weightKg]);
  } else {
    await client.query(
      `INSERT INTO user_weight_logs (user_id, weight_kg, recorded_at)
       VALUES ($1, $2, ($3::date + interval '12 hours') AT TIME ZONE $4)`,
      [userId, point.weightKg, point.date, profileTimeZone],
    );
  }
  // Historical entries must not replace the current account weight.
  await client.query(
    `UPDATE user_profiles SET weight_kg = $2, updated_at = now()
      WHERE user_id = $1 AND NOT EXISTS (
        SELECT 1 FROM user_weight_logs
         WHERE user_id = $1 AND (recorded_at AT TIME ZONE $4)::date > $3::date
      )`, [userId, point.weightKg, point.date, profileTimeZone],
  );
  return readRow(client, userId);
}

export const nutritionStore = {
  async read(userId) {
    await ensureNutritionSchema();
    return readRow(getPool(), userId);
  },
  async mutate(userId, revision, callback) {
    await ensureNutritionSchema();
    return withTransaction(async client => {
      await client.query('INSERT INTO user_nutrition(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING', [userId]);
      await client.query('SELECT user_id FROM user_nutrition WHERE user_id=$1 FOR UPDATE', [userId]);
      await client.query('SELECT user_id FROM user_profiles WHERE user_id=$1 FOR UPDATE', [userId]);
      const row = await readRow(client, userId);
      if (row.revision !== revision) throw new NutritionError('El plan cambió en otra sesión. Recarga antes de guardar.', 409);
      const state = await callback(row.state, { ...row, recordWeight: point => recordWeight(client, userId, point) });
      const stored = nutritionStateForStorage(state);
      await client.query(
        'UPDATE user_nutrition SET state=$2::jsonb,revision=revision+1,updated_at=now() WHERE user_id=$1',
        [userId, JSON.stringify(stored)],
      );
      return readRow(client, userId);
    });
  },
};
