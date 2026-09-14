import { readFile } from "node:fs/promises";
import { getPool, closeDatabase } from "../src/config/database.js";

const client = await getPool().connect();
try {
  await client.query("BEGIN");
  const pablo = (await client.query("SELECT id, full_name FROM app_users WHERE username = $1", ["pabloe2v"])).rows[0];
  if (!pablo || pablo.full_name.trim().toLocaleLowerCase() !== "pablo valenciano vargas") {
    throw new Error("No se encontró la cuenta esperada de Pablo Valenciano Vargas. No se aplicaron cambios.");
  }
  await client.query(await readFile(new URL("../db/user-access.sql", import.meta.url), "utf8"));
  await client.query("UPDATE app_users SET role = 'admin', is_active = true, updated_at = now() WHERE id = $1 AND (role <> 'admin' OR NOT is_active)", [pablo.id]);
  await client.query("COMMIT");
  console.log(JSON.stringify((await client.query("SELECT username, role, is_active FROM app_users ORDER BY username")).rows));
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await closeDatabase();
}
