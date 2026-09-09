import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const directory = dirname(fileURLToPath(import.meta.url));
const databaseFile = join(directory, "data", "app-data.json");
const defaultPlanFile = join(directory, "data", "default-plan.json");

function isPlan(plan) {
  return Boolean(
    plan &&
      typeof plan.id === "string" &&
      typeof plan.name === "string" &&
      Array.isArray(plan.days) &&
      plan.days.length > 0,
  );
}

function normalise(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.plans) || !data.plans.every(isPlan)) {
    throw new Error("El formato de los datos no es válido.");
  }
  if (!data.plans.length) throw new Error("Debe existir al menos una rutina.");
  return {
    version: 1,
    plans: data.plans,
    activePlanId: data.plans.some((plan) => plan.id === data.activePlanId)
      ? data.activePlanId
      : data.plans[0].id,
    progress: data.progress && typeof data.progress === "object" ? data.progress : {},
  };
}

export async function readAppData() {
  try {
    return normalise(JSON.parse(await readFile(databaseFile, "utf8")));
  } catch (error) {
    if (error && error.code !== "ENOENT") throw error;
    const defaultPlan = JSON.parse(await readFile(defaultPlanFile, "utf8"));
    const initial = {
      version: 1,
      plans: [defaultPlan],
      activePlanId: defaultPlan.id,
      progress: {},
    };
    await writeAppData(initial);
    return initial;
  }
}

export async function writeAppData(data) {
  const safeData = normalise(data);
  await mkdir(dirname(databaseFile), { recursive: true });
  const temporaryFile = `${databaseFile}.${randomUUID()}.tmp`;
  await writeFile(temporaryFile, `${JSON.stringify(safeData, null, 2)}\n`, "utf8");
  await rename(temporaryFile, databaseFile);
  return safeData;
}
