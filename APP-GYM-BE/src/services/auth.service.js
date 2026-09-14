import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { ensureSchema, getPool, postgresEnabled } from "../config/database.js";

const scrypt = promisify(scryptCallback);
const cookieName = "pulso_session";
const sessionDays = Math.max(1, Math.min(90, Number(process.env.SESSION_DAYS) || 30));

function publicUser(row) {
  return { id: row.id, fullName: row.full_name, username: row.username, role: row.role };
}

function parseCookies(header = "") {
  return Object.fromEntries(
    header.split(";").map((item) => item.trim()).filter(Boolean).map((item) => {
      const separator = item.indexOf("=");
      return [decodeURIComponent(item.slice(0, separator)), decodeURIComponent(item.slice(separator + 1))];
    }),
  );
}

function tokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function passwordHash(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64, { N: 16_384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("base64")}$${Buffer.from(derived).toString("base64")}`;
}

async function passwordMatches(password, encoded) {
  try {
    const [algorithm, n, r, p, salt, expected] = String(encoded).split("$");
    if (algorithm !== "scrypt") return false;
    const expectedBuffer = Buffer.from(expected, "base64");
    const actual = Buffer.from(await scrypt(password, Buffer.from(salt, "base64"), expectedBuffer.length, {
      N: Number(n), r: Number(r), p: Number(p),
    }));
    return expectedBuffer.length === actual.length && timingSafeEqual(expectedBuffer, actual);
  } catch {
    return false;
  }
}

function secureCookie(request) {
  return process.env.COOKIE_SECURE === "true" || request.headers["x-forwarded-proto"] === "https";
}

function setSessionCookie(request, response, token, expiresAt) {
  response.cookie(cookieName, token, {
    httpOnly: true,
    secure: secureCookie(request),
    sameSite: "strict",
    path: "/",
    expires: expiresAt,
  });
}

function clearSessionCookie(request, response) {
  response.clearCookie(cookieName, { httpOnly: true, secure: secureCookie(request), sameSite: "strict", path: "/" });
}

async function createSession(request, response, userId) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + sessionDays * 86_400_000);
  await getPool().query(
    `INSERT INTO user_sessions (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES ($1,$2,$3,$4,$5)`,
    [userId, tokenHash(token), expiresAt, String(request.headers["user-agent"] || "").slice(0, 500), request.ip || null],
  );
  setSessionCookie(request, response, token, expiresAt);
}

export async function getRequestUser(request) {
  if (!postgresEnabled) {
    return null;
  }
  await ensureSchema();
  const token = parseCookies(request.headers.cookie)[cookieName];
  if (!token) return null;
  const result = await getPool().query(
    `SELECT u.id, u.full_name, u.username, u.role
       FROM user_sessions s JOIN app_users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_active = true`,
    [tokenHash(token)],
  );
  return result.rows[0] ? publicUser(result.rows[0]) : null;
}

export async function authStatus(request) {
  if (!postgresEnabled) throw new Error("Configura PostgreSQL para registrar usuarios e iniciar sesión.");
  await ensureSchema();
  const count = await getPool().query("SELECT count(*)::integer AS count FROM app_users");
  return {
    setupRequired: count.rows[0].count === 0,
    user: await getRequestUser(request),
    requiresSetupToken: Boolean(process.env.ADMIN_SETUP_TOKEN),
  };
}

function validateAccount(input) {
  const fullName = String(input.fullName || "").trim();
  const username = String(input.username || "").trim();
  const password = String(input.password || "");
  if (fullName.length < 3 || fullName.length > 150) {
    throw new Error("El nombre debe tener entre 3 y 150 caracteres.");
  }
  if (!/^[A-Za-z0-9._-]{3,50}$/.test(username)) {
    throw new Error("El usuario debe tener entre 3 y 50 caracteres válidos (letras, números, puntos, guiones).");
  }
  if (password.length < 12 || password.length > 256 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    throw new Error("La contraseña debe tener entre 12 y 256 caracteres, mayúscula, minúscula y número.");
  }
  return { fullName, username, password };
}

export async function setupAdmin(request, response, input) {
  return createAccount(request, response, input, true);
}

export async function register(request, response, input) {
  return createAccount(request, response, input, false);
}

async function createAccount(request, response, input, initialAdmin) {
  if (!postgresEnabled) throw new Error("La configuración inicial requiere PostgreSQL.");
  await ensureSchema();
  const { fullName, username, password } = validateAccount(input);
  const setupToken = String(input.setupToken || "").trim();
  const expectedToken = (process.env.ADMIN_SETUP_TOKEN || "").trim();

  // Si ADMIN_SETUP_TOKEN está configurado en el servidor/Docker, se exige y valida
  if (initialAdmin && expectedToken) {
    if (!setupToken) throw new Error("Se requiere el código de configuración ADMIN_SETUP_TOKEN.");
    const actual = Buffer.from(setupToken);
    const expected = Buffer.from(expectedToken);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      throw new Error("El código de configuración no es válido.");
    }
  }

  const encodedPassword = await passwordHash(password);
  const client = await getPool().connect();
  let user;
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE app_users IN EXCLUSIVE MODE");
    const hasUsers = (await client.query("SELECT 1 FROM app_users LIMIT 1")).rowCount > 0;
    if (initialAdmin && hasUsers) throw new Error("La cuenta inicial ya fue creada. Usa Crear cuenta o inicia sesión.");
    if (!initialAdmin && !hasUsers) throw new Error("Primero debe configurarse la cuenta administradora inicial.");
    const result = await client.query(
      `INSERT INTO app_users (full_name, username, password_hash, role, is_active)
       VALUES ($1,$2,$3,$4,$5) RETURNING id, full_name, username, role`,
      [fullName, username, encodedPassword, initialAdmin ? "admin" : "user", initialAdmin],
    );
    user = result.rows[0];
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") throw new Error("Ese nombre de usuario ya está registrado. Elige otro o inicia sesión.");
    throw error;
  } finally {
    client.release();
  }
  if (!initialAdmin) return { pendingApproval: true };
  await createSession(request, response, user.id);
  return publicUser(user);
}

export async function login(request, response, input) {
  if (!postgresEnabled) throw new Error("El inicio de sesión requiere PostgreSQL.");
  await ensureSchema();
  const username = String(input.username || "").trim();
  const result = await getPool().query(
    "SELECT id, full_name, username, role, password_hash, is_active FROM app_users WHERE username = $1",
    [username],
  );
  const user = result.rows[0];
  const valid = user && await passwordMatches(String(input.password || ""), user.password_hash);
  if (!valid) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    throw new Error("Usuario o contraseña incorrectos.");
  }
  if (!user.is_active) throw new Error("Tu cuenta está pendiente de aprobación o fuera de la whitelist. Contacta a un administrador.");
  await getPool().query("UPDATE app_users SET last_login_at = now() WHERE id = $1", [user.id]);
  await createSession(request, response, user.id);
  return publicUser(user);
}

export async function logout(request, response) {
  const token = parseCookies(request.headers.cookie)[cookieName];
  if (postgresEnabled && token) await getPool().query("DELETE FROM user_sessions WHERE token_hash = $1", [tokenHash(token)]);
  clearSessionCookie(request, response);
}

export async function requireAuth(request, response, next) {
  try {
    const user = await getRequestUser(request);
    if (!user) return response.status(401).json({ error: "Debes iniciar sesión." });
    request.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAdmin(request, response, next) {
  if (request.user?.role !== "admin") return response.status(403).json({ error: "Este espacio es exclusivo del administrador." });
  next();
}
