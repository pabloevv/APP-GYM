import { ensureSchema, getPool } from "../config/database.js";
import { validateTrainingPreferences } from './routine-generator.service.js';

export async function getUserProfile(userId) {
  await ensureSchema();
  const pool = getPool();

  const profileResult = await pool.query(
    `SELECT user_id, birth_date, gender, height_cm, weight_kg, weight_unit,
            training_days_per_week, experience_level,
            fitness_goal, notes, created_at, updated_at, athletic_goal, reduce_body_fat, available_equipment, sport_days
       FROM user_profiles
      WHERE user_id = $1`,
    [userId],
  );

  const injuriesResult = await pool.query(
    `SELECT i.id, i.user_id, i.muscle_id, m.code AS muscle_code, m.display_name AS muscle_name,
            i.injury_name, i.severity, i.status, i.notes, i.created_at, i.updated_at
       FROM user_injuries i
       JOIN muscles m ON m.id = i.muscle_id
      WHERE i.user_id = $1
      ORDER BY (i.status = 'active') DESC, i.created_at DESC`,
    [userId],
  );

  const musclesResult = await pool.query(
    `SELECT id, code, display_name FROM muscles ORDER BY display_name ASC`,
  );

  const weightLogsResult = await pool.query(
    `SELECT id, weight_kg, recorded_at
       FROM user_weight_logs
      WHERE user_id = $1
      ORDER BY recorded_at DESC
      LIMIT 12`,
    [userId],
  );

  const rawProfile = profileResult.rows[0];

  const profile = rawProfile
    ? {
        userId: rawProfile.user_id,
        birthDate: rawProfile.birth_date ? rawProfile.birth_date.toISOString().split("T")[0] : null,
        gender: rawProfile.gender,
        heightCm: rawProfile.height_cm != null ? Number(rawProfile.height_cm) : null,
        weightKg: rawProfile.weight_kg != null ? Number(rawProfile.weight_kg) : null,
        weightUnit: rawProfile.weight_unit || "kg",
        trainingDaysPerWeek: Number(rawProfile.training_days_per_week || 3),
        experienceLevel: rawProfile.experience_level || "intermediate",
        fitnessGoal: rawProfile.fitness_goal || "muscle",
        athleticGoal: rawProfile.athletic_goal,
        reduceBodyFat: rawProfile.reduce_body_fat,
        availableEquipment: rawProfile.available_equipment,
        sportDays: rawProfile.sport_days,
        notes: rawProfile.notes || "",
        updatedAt: rawProfile.updated_at,
      }
    : {
        userId,
        birthDate: null,
        gender: null,
        heightCm: null,
        weightKg: null,
        weightUnit: "kg",
        trainingDaysPerWeek: 3,
        experienceLevel: "intermediate",
        fitnessGoal: "muscle",
        athleticGoal: 'none', reduceBodyFat: false, availableEquipment: [], sportDays: [],
        notes: "",
        updatedAt: null,
      };

  return {
    profile,
    injuries: injuriesResult.rows.map((row) => ({
      id: row.id,
      muscleId: row.muscle_id,
      muscleCode: row.muscle_code,
      muscleName: row.muscle_name,
      injuryName: row.injury_name,
      severity: row.severity,
      status: row.status,
      notes: row.notes || "",
      createdAt: row.created_at,
    })),
    muscles: musclesResult.rows.map((row) => ({
      id: row.id,
      code: row.code,
      displayName: row.display_name,
    })),
    weightHistory: weightLogsResult.rows.map((row) => ({
      id: row.id,
      weightKg: Number(row.weight_kg),
      recordedAt: row.recorded_at,
    })),
  };
}

export async function saveUserProfile(userId, data) {
  await ensureSchema();
  const pool = getPool();

  const birthDate = data.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(String(data.birthDate)) ? data.birthDate : null;
  const gender = ["male", "female", "other", "prefer_not_to_say"].includes(data.gender) ? data.gender : null;
  const heightCm = Number(data.heightCm) >= 50 && Number(data.heightCm) <= 260 ? Number(data.heightCm) : null;
  const weightKg = Number(data.weightKg) >= 20 && Number(data.weightKg) <= 500 ? Number(data.weightKg) : null;
  const weightUnit = data.weightUnit === "lb" ? "lb" : "kg";
  const trainingDays = Math.max(1, Math.min(7, Number(data.trainingDaysPerWeek) || 3));
  const experience = ["beginner", "intermediate", "advanced"].includes(data.experienceLevel) ? data.experienceLevel : "intermediate";
  const goal = ["recomposition", "muscle", "tone", "weight-loss", "home", "strength", "rehab"].includes(data.fitnessGoal) ? data.fitnessGoal : "muscle";
  const notes = typeof data.notes === "string" ? data.notes.slice(0, 2000) : "";
  const training = validateTrainingPreferences({ ...(await getUserProfile(userId)).profile, ...data });

  await pool.query(
    `INSERT INTO user_profiles (
       user_id, birth_date, gender, height_cm, weight_kg, weight_unit,
       training_days_per_week, experience_level,
       fitness_goal, notes, athletic_goal, reduce_body_fat, available_equipment, sport_days, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, now())
     ON CONFLICT (user_id) DO UPDATE SET
       birth_date = EXCLUDED.birth_date,
       gender = EXCLUDED.gender,
       height_cm = EXCLUDED.height_cm,
       weight_kg = EXCLUDED.weight_kg,
       weight_unit = EXCLUDED.weight_unit,
       training_days_per_week = EXCLUDED.training_days_per_week,
       experience_level = EXCLUDED.experience_level,
       fitness_goal = EXCLUDED.fitness_goal,
       notes = EXCLUDED.notes,
       athletic_goal = EXCLUDED.athletic_goal,
       reduce_body_fat = EXCLUDED.reduce_body_fat,
       available_equipment = EXCLUDED.available_equipment,
       sport_days = EXCLUDED.sport_days,
       updated_at = now()`,
    [userId, birthDate, gender, heightCm, weightKg, weightUnit, trainingDays, experience, goal, notes,
      training.athleticGoal, training.reduceBodyFat, training.availableEquipment, training.sportDays],
  );

  // Si hay peso especificado, registrar en el log si es diferente al último o si no hay registros
  if (weightKg != null) {
    const lastLog = await pool.query(
      `SELECT weight_kg FROM user_weight_logs WHERE user_id = $1 ORDER BY recorded_at DESC LIMIT 1`,
      [userId],
    );
    if (!lastLog.rows[0] || Math.abs(Number(lastLog.rows[0].weight_kg) - weightKg) >= 0.1) {
      await pool.query(
        `INSERT INTO user_weight_logs (user_id, weight_kg) VALUES ($1, $2)`,
        [userId, weightKg],
      );
    }
  }

  return getUserProfile(userId);
}

export async function addInjury(userId, data) {
  await ensureSchema();
  const pool = getPool();

  const muscleId = Number(data.muscleId);
  if (!Number.isInteger(muscleId) || muscleId <= 0) {
    throw new Error("Debes seleccionar un grupo muscular válido.");
  }
  const injuryName = String(data.injuryName || "").trim();
  if (injuryName.length < 2) {
    throw new Error("El nombre de la lesión o molestia debe tener al menos 2 caracteres.");
  }
  const severity = ["mild", "moderate", "severe"].includes(data.severity) ? data.severity : "moderate";
  const status = ["active", "recovering", "healed"].includes(data.status) ? data.status : "active";
  const notes = String(data.notes || "").slice(0, 1000);

  const result = await pool.query(
    `INSERT INTO user_injuries (user_id, muscle_id, injury_name, severity, status, notes)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, user_id, muscle_id, injury_name, severity, status, notes, created_at`,
    [userId, muscleId, injuryName, severity, status, notes],
  );

  const muscle = await pool.query(`SELECT code, display_name FROM muscles WHERE id = $1`, [muscleId]);

  return {
    id: result.rows[0].id,
    muscleId,
    muscleCode: muscle.rows[0]?.code || "",
    muscleName: muscle.rows[0]?.display_name || "",
    injuryName,
    severity,
    status,
    notes,
    createdAt: result.rows[0].created_at,
  };
}

export async function updateInjury(userId, injuryId, data) {
  await ensureSchema();
  const pool = getPool();

  const severity = ["mild", "moderate", "severe"].includes(data.severity) ? data.severity : undefined;
  const status = ["active", "recovering", "healed"].includes(data.status) ? data.status : undefined;
  const injuryName = typeof data.injuryName === "string" && data.injuryName.trim().length >= 2 ? data.injuryName.trim() : undefined;
  const notes = typeof data.notes === "string" ? data.notes.slice(0, 1000) : undefined;
  const muscleId = Number(data.muscleId) > 0 ? Number(data.muscleId) : undefined;

  const result = await pool.query(
    `UPDATE user_injuries
        SET injury_name = COALESCE($3, injury_name),
            muscle_id = COALESCE($4, muscle_id),
            severity = COALESCE($5, severity),
            status = COALESCE($6, status),
            notes = COALESCE($7, notes),
            updated_at = now()
      WHERE id = $1 AND user_id = $2
  RETURNING id, user_id, muscle_id, injury_name, severity, status, notes, created_at, updated_at`,
    [injuryId, userId, injuryName, muscleId, severity, status, notes],
  );

  if (!result.rows[0]) {
    throw new Error("Lesión no encontrada o no tienes permisos para editarla.");
  }

  const muscle = await pool.query(`SELECT code, display_name FROM muscles WHERE id = $1`, [result.rows[0].muscle_id]);

  return {
    ...result.rows[0],
    muscleCode: muscle.rows[0]?.code || "",
    muscleName: muscle.rows[0]?.display_name || "",
  };
}

export async function deleteInjury(userId, injuryId) {
  await ensureSchema();
  const pool = getPool();

  const result = await pool.query(
    `DELETE FROM user_injuries WHERE id = $1 AND user_id = $2 RETURNING id`,
    [injuryId, userId],
  );

  if (!result.rows[0]) {
    throw new Error("Lesión no encontrada o ya ha sido eliminada.");
  }

  return { success: true, id: injuryId };
}
