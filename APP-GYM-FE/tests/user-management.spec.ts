import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const plan = JSON.parse(readFileSync(new URL("../../APP-GYM-BE/data/default-plan.json", import.meta.url), "utf8"));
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
    else if (path === "/admin/users") { adminReads++; json = users; }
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

for (const width of [390, 1440]) {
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
