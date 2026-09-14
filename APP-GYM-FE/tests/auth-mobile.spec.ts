import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const defaultPlan = JSON.parse(readFileSync(new URL("../../APP-GYM-BE/data/default-plan.json", import.meta.url), "utf8"));
const user = { id: "test-user", fullName: "Ana Rodríguez", username: "ana", role: "user" };

async function mockApi(page: Page, { signedIn = false, setup = false, admin = false } = {}) {
  let activeUser = signedIn ? { ...user, role: admin ? "admin" : "user" } : null;
  let data = { version: 1, plans: [structuredClone(defaultPlan)], activePlanId: defaultPlan.id, progress: {} };
  const submitted: { path: string; body: Record<string, string> }[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204 });
    let json: unknown;
    if (path === "/auth/session") json = { setupRequired: setup, requiresSetupToken: setup, user: activeUser };
    else if (["/auth/register", "/auth/setup", "/auth/login"].includes(path)) {
      const body = route.request().postDataJSON();
      submitted.push({ path, body });
      if (path === "/auth/register") json = { pendingApproval: true };
      else {
        activeUser = { ...user, fullName: body.fullName || user.fullName, role: path === "/auth/setup" ? "admin" : "user" };
        json = { user: activeUser };
      }
    } else if (path === "/auth/logout") {
      activeUser = null;
      return route.fulfill({ status: 204 });
    } else if (path === "/app-data") {
      if (route.request().method() === "PUT") data = route.request().postDataJSON();
      json = data;
    } else if (path === "/exercises") json = [];
    else return route.fulfill({ status: 404 });
    return route.fulfill({ json });
  });
  return submitted;
}

async function expectFits(page: Page) {
  const size = await page.evaluate(() => ({ width: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
  expect(size.page).toBeLessThanOrEqual(size.width + 1);
}

for (const width of [320, 375, 390, 430]) {
  test(`registro y navegación en teléfono de ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    const submitted = await mockApi(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Crea tu cuenta" })).toBeVisible();
    await expect(page.getByLabel("Nombre completo")).toBeEmpty();
    await expect(page.getByLabel("Usuario", { exact: true })).toBeEmpty();
    await expect(page.locator("body")).not.toContainText(/pablo/i);
    await expectFits(page);
    if (width === 390) await page.screenshot({ path: testInfo.outputPath("registro-movil.png"), fullPage: true });
    await page.getByLabel("Nombre completo").fill("Ana Rodríguez");
    await page.getByLabel("Usuario", { exact: true }).fill("ana");
    await page.getByLabel("Contraseña", { exact: true }).fill("UnaClaveSegura123");
    await page.getByLabel("Confirmar contraseña").fill("UnaClaveDistinta123");
    await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("no coinciden");
    expect(submitted).toHaveLength(0);
    await page.getByLabel("Confirmar contraseña").fill("UnaClaveSegura123");
    await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Un administrador debe agregarte");
    // The mock login represents a subsequent login after admin approval.
    await page.getByLabel("Usuario", { exact: true }).fill("ana");
    await page.getByLabel("Contraseña", { exact: true }).fill("UnaClaveSegura123");
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Mi plan." })).toBeVisible();
    expect(submitted[0].path).toBe("/auth/register");
    await expect(page.locator(".small-avatar")).toHaveText("AR");
    await expectFits(page);
    if (width === 390) await page.screenshot({ path: testInfo.outputPath("plan-movil.png"), fullPage: true });
    const nav = page.getByRole("navigation", { name: "Navegación móvil" });
    for (const title of ["Rutinas", "Progreso", "Plan"]) {
      await nav.getByRole("button", { name: title, exact: true }).click();
      await expectFits(page);
    }
    await nav.getByRole("button", { name: "Rutinas", exact: true }).click();
    await page.getByRole("button", { name: /^Editar / }).first().click();
    await expect(page.getByRole("heading", { name: "Editar rutina completa" })).toBeVisible();
    await expectFits(page);
    await nav.getByRole("button", { name: "Plan", exact: true }).click();
    await page.getByRole("button", { name: "Ver plan completo", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectFits(page);
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();
    await page.locator(".exercise-info").first().click();
    await expect(page.locator(".ep-dialog")).toBeVisible();
    await expectFits(page);
    expect(await page.locator(".ep-dialog").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (width === 390) await page.screenshot({ path: testInfo.outputPath("ejercicio-movil.png"), fullPage: true });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Cerrar sesión", exact: true }).filter({ visible: true }).click();
    await expect(page.getByRole("heading", { name: "Crea tu cuenta" })).toBeVisible();
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
    await expect(page.getByLabel("Nombre completo")).toHaveCount(0);
    await page.getByLabel("Usuario", { exact: true }).fill("ana");
    await page.getByLabel("Contraseña", { exact: true }).fill("UnaClaveSegura123");
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Mi plan." })).toBeVisible();
    expect(submitted.at(-1)?.path).toBe("/auth/login");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Mi plan." })).toBeVisible();
  });
}

test("alta inicial sin identidad predefinida y con código de configuración", async ({ page }) => {
  const submitted = await mockApi(page, { setup: true });
  await page.goto("/");
  await expect(page.getByLabel("Nombre completo")).toBeEmpty();
  await page.getByLabel("Nombre completo").fill("María Solano");
  await page.getByLabel("Usuario", { exact: true }).fill("maria");
  await page.getByLabel("Contraseña", { exact: true }).fill("UnaClaveSegura123");
  await page.getByLabel("Confirmar contraseña").fill("UnaClaveSegura123");
  await page.getByLabel("Código de configuración").fill("setup-code");
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Mi plan." })).toBeVisible();
  expect(submitted[0]).toMatchObject({ path: "/auth/setup", body: { fullName: "María Solano", setupToken: "setup-code" } });
});

for (const width of [320, 430, 768, 1440]) {
  test(`navegación del administrador sin desbordamiento a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page, { signedIn: true, admin: true });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Mi plan." })).toBeVisible();
    await expectFits(page);
    const nav = page.getByRole("navigation", { name: width <= 700 ? "Navegación móvil" : "Navegación principal" });
    await nav.getByRole("button", { name: "Ejercicios", exact: true }).click();
    await expectFits(page);
    await page.getByRole("button", { name: /Nuevo ejercicio/ }).click();
    await expectFits(page);
    await expect(page.getByLabel("Nombre canónico", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Añadir vídeo" }).click();
    await page.getByLabel("Pecho", { exact: true }).check();
    await expectFits(page);
  });
}
