import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const plan = JSON.parse(readFileSync(new URL("../../APP-GYM-BE/data/default-plan.json", import.meta.url), "utf8"));
const emptyTraining = { status: 'no-routines', routineCount: 0, activeRoutineId: null, activeRoutineName: null,
  trainingDays: 0, completedDays: 0, inProgressDays: 0, lastActivityAt: null };
async function mockApi(page: Page, role: "admin" | "user" | null) {
  const users = [
    { id: "admin-id", fullName: "Pablo Valenciano Vargas", username: "pabloe2v", role: "admin", isActive: true, createdAt: "2026-09-01" },
    { id: "user-id", fullName: "Usuario Pendiente", username: "pendiente", role: "user", isActive: false, createdAt: "2026-09-02" },
  ];
  let adminReads = 0;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    let json: unknown;
    if (path === "/auth/session") json = { setupRequired: false, user: role ? { ...users[0], role } : null };
    else if (path === "/auth/register") json = { pendingApproval: true };
    else if (path === "/app-data") json = { version: 1, plans: [plan], activePlanId: plan.id, progress: {} };
    else if (path === "/exercises") json = [];
    else if (path === "/admin/users") { adminReads++; json = users.map((user) => ({ ...user, training: emptyTraining })); }
    else if (path.startsWith("/admin/users/") && route.request().method() === "PATCH") {
      const user = users.find((item) => item.id === path.split("/").pop());
      Object.assign(user!, route.request().postDataJSON());
      json = user;
    } else return route.fulfill({ status: 404 });
    return route.fulfill({ json });
  });
  return () => adminReads;
}

test("registration waits for approval without loading the workspace", async ({ page }) => {
  await mockApi(page, null);
  let workspaceReads = 0;
  page.on("request", (request) => { if (request.url().endsWith("/app-data")) workspaceReads++; });
  await page.goto("/");
  await page.getByLabel("Nombre completo").fill("Usuario Pendiente");
  await page.getByLabel("Usuario", { exact: true }).fill("pendiente");
  await page.getByLabel("Contraseña", { exact: true }).fill("UnaClaveSegura123");
  await page.getByLabel("Confirmar contraseña").fill("UnaClaveSegura123");
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Un administrador debe agregarte");
  await expect(page.getByRole("heading", { name: "Bienvenido de nuevo" })).toBeVisible();
  expect(workspaceReads).toBe(0);
});

test("non-admin cannot open management or request the user list", async ({ page }) => {
  const reads = await mockApi(page, "user");
  await page.goto("/admin/management");
  await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
  expect(reads()).toBe(0);
});

for (const width of [320, 390, 1440]) {
  test(`admin manages whitelist and roles at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await mockApi(page, "admin");
    await page.goto("/admin/management");
    await expect(page.getByRole("heading", { name: "Gestión de usuarios" })).toBeVisible();
    const user = page.getByRole("article").filter({ hasText: "Usuario Pendiente" });
    await user.getByRole("button", { name: "Aprobar y agregar" }).click();
    await expect(user.getByRole("button", { name: "Quitar de whitelist" })).toBeEnabled();
    await user.getByLabel("Rol de pendiente").selectOption("admin");
    await expect(page.getByRole("status")).toContainText("Acceso actualizado");
    await expect(user.getByLabel("Rol de pendiente")).toBeEnabled();
    await user.getByRole("button", { name: "Quitar de whitelist" }).click();
    await expect(user.getByRole("button", { name: "Aprobar y agregar" })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("management.png"), fullPage: true });
  });
}

const memberTraining = { ...emptyTraining, status: 'in-progress', routineCount: 1, activeRoutineId: 'routine-id',
  activeRoutineName: 'Fuerza de principiante', trainingDays: 3, completedDays: 1, inProgressDays: 1, lastActivityAt: '2026-10-12T15:00:00Z' };
const trainingDetail = { userId: 'user-id', summary: memberTraining, routines: [{
  id: 'routine-id', name: memberTraining.activeRoutineName, isActive: true, trainingDays: 3, completedDays: 1,
  inProgressDays: 1, lastActivityAt: memberTraining.lastActivityAt, days: [
    { id: 'd1', day: 1, week: 1, type: 'Fuerza', status: 'completed', exerciseCount: 2, completedExercises: 2, completedSets: 6,
      startedAt: '2026-10-10T15:00:00Z', completedAt: '2026-10-10T16:00:00Z', lastActivityAt: '2026-10-10T16:00:00Z' },
    { id: 'd2', day: 2, week: 1, type: 'Fuerza', status: 'in-progress', exerciseCount: 2, completedExercises: 1, completedSets: 3,
      startedAt: memberTraining.lastActivityAt, completedAt: null, lastActivityAt: memberTraining.lastActivityAt },
    { id: 'd3', day: 3, week: 1, type: 'Fuerza', status: 'not-started', exerciseCount: 2, completedExercises: 0, completedSets: 0,
      startedAt: null, completedAt: null, lastActivityAt: null },
    { id: 'd4', day: 4, week: 1, type: 'Descanso', status: 'rest', exerciseCount: 0, completedExercises: 0, completedSets: 0,
      startedAt: null, completedAt: null, lastActivityAt: null },
  ],
}] };

for (const width of [320, 390, 1440]) {
  test(`admin inspects routine completion at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await mockApi(page, 'admin');
    await page.route('**/api/v1/admin/users', (route) => route.fulfill({ json: [
      { id: 'user-id', fullName: 'Usuario con rutina', username: 'miembro', role: 'user', isActive: true, createdAt: '2026-09-01', training: memberTraining },
      { id: 'empty-id', fullName: 'Usuario sin rutina', username: 'nuevo', role: 'user', isActive: true, createdAt: '2026-09-01', training: emptyTraining },
    ] }));
    let reads = 0;
    await page.route('**/api/v1/admin/users/user-id', (route) => route.fulfill({ json:
      { id: 'user-id', fullName: 'Usuario con rutina', username: 'miembro', createdAt: '2026-09-01', training: null, ...route.request().postDataJSON() },
    }));
    await page.route('**/api/v1/admin/users/user-id/training', (route) => { reads++; return route.fulfill({ json: trainingDetail }); });
    await page.goto('/admin/management');
    const member = page.getByRole('article').filter({ hasText: 'Usuario con rutina' });
    await expect(member).toContainText('1 de 3 entrenamientos completados');
    await expect(member).toContainText('Fuerza de principiante');
    expect(reads).toBe(0);
    await member.getByRole('button', { name: 'Ver rutinas y avance' }).click();
    const detail = page.getByRole('region', { name: 'Rutinas de miembro' });
    await expect(detail.getByText('Semana 1 · Día 1')).toBeVisible();
    await expect(detail).toContainText('1 de 2 ejercicios · 3 series registradas');
    await expect(detail.getByText('Pendiente', { exact: true })).toBeVisible();
    await expect(detail.getByText('Descanso', { exact: true })).toHaveCount(2);
    await expect(member.getByRole('progressbar')).toHaveAttribute('max', '3');
    // Access changes must retain the independent training summary.
    await member.getByRole('button', { name: 'Quitar de whitelist' }).click();
    await expect(member).toContainText('1 de 3 entrenamientos completados');
    await page.getByLabel('Seguimiento', { exact: true }).selectOption('no-routines');
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByRole('article')).toContainText('Usuario sin rutina');
    await page.getByLabel('Seguimiento', { exact: true }).selectOption('all');
    await expect(page.getByRole('region', { name: 'Rutinas de miembro' })).toContainText('3 series registradas');
    const beforeRefresh = reads;
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Rutinas de miembro' })).toContainText('3 series registradas');
    expect(reads).toBe(beforeRefresh + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('training.png'), fullPage: true });
  });
}

test('malformed list and detail responses preserve navigation and allow recovery', async ({ page }) => {
  await mockApi(page, 'admin');
  let validList = false;
  await page.route('**/api/v1/admin/users', (route) => route.fulfill({ json: validList ? [
    { id: 'user-id', fullName: 'Usuario con rutina', username: 'miembro', role: 'user', isActive: true, createdAt: '2026-09-01', training: memberTraining },
  ] : { users: [] } }));
  let attempt = 0;
  await page.route('**/api/v1/admin/users/user-id/training', (route) => {
    attempt++;
    return attempt === 1 ? route.fulfill({ json: { ...trainingDetail, routines: [{ ...trainingDetail.routines[0], days: null }] } })
      : attempt === 2 ? route.fulfill({ status: 503, json: { error: 'Conexión interrumpida' } }) : route.fulfill({ json: trainingDetail });
  });
  await page.goto('/admin/management');
  await expect(page.getByRole('alert')).toContainText('lista de usuarios recibida no es válida');
  await expect(page.getByRole('button', { name: 'Volver a mi plan' })).toBeVisible();
  validList = true;
  await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
  await page.getByRole('button', { name: 'Ver rutinas y avance' }).click();
  await expect(page.getByRole('alert')).toContainText('seguimiento recibidos no son válidos');
  await page.getByRole('button', { name: 'Reintentar seguimiento' }).click();
  await expect(page.getByRole('alert')).toContainText('Conexión interrumpida');
  await page.getByRole('button', { name: 'Reintentar seguimiento' }).click();
  await expect(page.getByRole('region', { name: 'Rutinas de miembro' })).toContainText('3 series registradas');
  await expect(page.getByRole('button', { name: 'Volver a mi plan' })).toBeVisible();
});
