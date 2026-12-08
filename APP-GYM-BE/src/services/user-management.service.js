import { ensureSchema, getPool, withTransaction } from "../config/database.js";
import { describeUserTraining } from './user-training.service.js';

const fields = `id, full_name AS "fullName", username, role, is_active AS "isActive", created_at AS "createdAt"`;

export async function listUsers() {
  await ensureSchema();
  const result = await getPool().query(`SELECT u.id, u.full_name AS "fullName", u.username, u.role,
    u.is_active AS "isActive", u.created_at AS "createdAt", s.payload,
    (SELECT max(h.completed_at) FROM user_exercise_history h WHERE h.user_id = u.id) AS "historyLastAt"
    FROM app_users u LEFT JOIN user_app_state s ON s.user_id = u.id ORDER BY u.is_active, u.created_at, u.id`);
  return result.rows.map(({ payload, historyLastAt, ...user }) => ({
    ...user, training: describeUserTraining(payload, historyLastAt).summary,
  }));
}

export async function updateUserAccess(actorId, userId, input) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error("Usuario inválido.");
  }
  if (!input || !["user", "admin"].includes(input.role) || typeof input.isActive !== "boolean") {
    throw new Error("Indica un rol válido y el estado de la whitelist.");
  }
  return withTransaction(async (client) => {
    // Serialize changes so two admins cannot simultaneously remove the last admin.
    await client.query("LOCK TABLE app_users IN EXCLUSIVE MODE");
    const actor = (await client.query("SELECT role, is_active FROM app_users WHERE id = $1", [actorId])).rows[0];
    if (actor?.role !== "admin" || !actor.is_active) throw new Error("Solo un administrador aprobado puede gestionar usuarios.");
    const target = (await client.query("SELECT role, is_active FROM app_users WHERE id = $1", [userId])).rows[0];
    if (!target) throw new Error("El usuario no existe.");
    if (target.role === "admin" && target.is_active && (input.role !== "admin" || !input.isActive)) {
      const others = await client.query("SELECT 1 FROM app_users WHERE role = 'admin' AND is_active AND id <> $1 LIMIT 1", [userId]);
      if (!others.rowCount) throw new Error("Debe permanecer al menos un administrador en la whitelist.");
    }
    const result = await client.query(
      `UPDATE app_users SET role = $2, is_active = $3, updated_at = now() WHERE id = $1 RETURNING ${fields}`,
      [userId, input.role, input.isActive],
    );
    if (!input.isActive || target.role !== input.role) {
      await client.query("DELETE FROM user_sessions WHERE user_id = $1", [userId]);
    }
    return result.rows[0];
  });
}
