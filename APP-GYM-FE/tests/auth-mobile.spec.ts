import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const defaultPlan = JSON.parse(readFileSync(new URL("../../APP-GYM-BE/data/default-plan.json", import.meta.url), "utf8"));
const user = { id: "test-user", fullName: "Ana Rodríguez", username: "ana", role: "user" };
const pickerCatalog = defaultPlan.days[0].sections
  .find((section: { id: string }) => section.id === "main")
  .exercises.slice(0, 6)
  .map((exercise: Record<string, unknown>, index: number) => ({
    ...exercise,
    id: `catalog-${index}`,
    category: "main",
    normalizedName: String(exercise.name).toLocaleLowerCase("es"),
    techniqueExplanation: "",
    techniqueSteps: [],
    recommendations: [],
    estimatedMinutes: 5,
    status: "active",
    aliases: [],
    muscleFocus: [],
    supportsWeight: true,
    weightUnit: "kg",
    videos: [{ id: `video-${index}`, label: "Demostración", orientation: "landscape", url: `https://youtu.be/dQw4w9WgXcQ?exercise=${index}` }],
  }));

async function mockApi(page: Page, { signedIn = false, setup = false, admin = false, catalog = [], appData }: { signedIn?: boolean; setup?: boolean; admin?: boolean; catalog?: unknown[]; appData?: Record<string, unknown> } = {}) {
  let activeUser = signedIn ? { ...user, role: admin ? "admin" : "user" } : null;
  let data = appData || { version: 1, plans: [structuredClone(defaultPlan)], activePlanId: defaultPlan.id, progress: {} };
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
    } else if (path === "/exercises") json = catalog;
    else return route.fulfill({ status: 404 });
    return route.fulfill({ json });
  });
  return submitted;
}

test("enfoque muscular usa únicamente ejercicios principales", async ({ page }) => {
  const plan = structuredClone(defaultPlan);
  const trainingDay = plan.days.find((day: { isRest: boolean }) => !day.isRest);
  trainingDay.sections.find((section: { id: string }) => section.id === "warmup").exercises = [{
    id: "warmup-neck",
    name: "Movilidad de cuello",
    muscles: ["neck"],
    material: [],
    videos: [],
  }];
  trainingDay.sections.find((section: { id: string }) => section.id === "cooldown").exercises = [{
    id: "cooldown-hips",
    name: "Estiramiento de cadera",
    muscles: ["hip-flexors"],
    material: [],
    videos: [],
  }];
  trainingDay.muscles = [...trainingDay.muscles, "neck", "hip-flexors"];
  await mockApi(page, {
    signedIn: true,
    appData: { version: 1, plans: [plan], activePlanId: plan.id, progress: {} },
  });
  await page.goto("/");
  const focus = page.locator(".muscles-card");
  await expect(focus).toContainText("Pecho");
  await expect(focus).not.toContainText("Cuello");
  await expect(focus).not.toContainText("Flexores de cadera");
});

for (const width of [390, 1440]) {
  test(`selector visual de ejercicios funciona a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page, { signedIn: true, catalog: pickerCatalog });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: width <= 700 ? "Navegación móvil" : "Navegación principal" });
    await nav.getByRole("button", { name: width <= 700 ? "Rutinas" : "Mis rutinas", exact: true }).click();
    await page.getByRole("button", { name: /^Editar / }).first().click();
    await expect(page.getByRole('heading', { name: 'Editar rutina', exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Añadir ejercicio a Principal del día 1" }).click();

    const dialog = page.getByRole("dialog", { name: "Añadir ejercicio" });
    const cards = dialog.getByRole('group', { name: 'Ejercicios disponibles' }).getByRole('button');
    await expect(cards).toHaveCount(6);
    await expect(dialog.locator(".thumbnail-play")).toHaveCount(6);
    const columns = await dialog.locator(".exercise-picker-grid").evaluate((element) =>
      getComputedStyle(element).gridTemplateColumns.split(" ").length,
    );
    expect(columns).toBe(width <= 600 ? 1 : 3);
    await expectFits(page);

    await dialog.getByLabel("Buscar ejercicio").fill("pec deck");
    await expect(cards).toHaveCount(1);
    await cards.click();
    await expect(cards).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByRole("button", { name: "Aplicar ajustes" })).toBeEnabled();
  });
}

for (const width of [320, 390, 1440]) {
  test(`creación manual guiada funciona a ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page, { signedIn: true, catalog: pickerCatalog });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: width <= 700 ? "Navegación móvil" : "Navegación principal" });
    await nav.getByRole("button", { name: width <= 700 ? "Rutinas" : "Mis rutinas", exact: true }).click();
    await page.getByRole("button", { name: "Crear rutina paso a paso", exact: true }).click();
    await page.getByRole("button", { name: "Crear manualmente", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Crea tu semana una sola vez" })).toBeVisible();
    await expectFits(page);
    if (width === 390) await page.screenshot({ path: testInfo.outputPath("manual-dias.png"), fullPage: true });

    await page.getByRole("button", { name: /Mié.*Entreno/ }).click();
    await page.getByRole("button", { name: /Vie.*Entreno/ }).click();
    await page.getByRole("button", { name: "Configurar fases" }).click();
    await page.locator(".manual-phase-controls").getByRole("button", { name: "2", exact: true }).click();
    await page.getByLabel("Semanas por fase").selectOption("1");
    await page.getByRole("button", { name: "Elegir ejercicios" }).click();

    await expect(page.getByRole("heading", { name: "Revisa ejercicios recomendados" })).toBeVisible();
    await expect(page.locator(".manual-exercise-card.selected")).not.toHaveCount(0);
    await expect(page.locator(".thumbnail-play")).not.toHaveCount(0);
    await expectFits(page);
    if (width === 390) await page.screenshot({ path: testInfo.outputPath("manual-ejercicios.png"), fullPage: true });
    await page.getByRole("button", { name: "Revisar plan" }).click();
    await expect(page.getByText("2 semanas · 2 fases · 1 día por semana", { exact: true })).toBeVisible();
    await expect(page.getByText("Preparación automática", { exact: true })).toBeVisible();
    if (width === 390) await page.screenshot({ path: testInfo.outputPath("manual-resumen.png"), fullPage: true });
    await page.getByRole("button", { name: /Crear rutina completa/ }).click();
    await expect(page.getByRole("region", { name: "Resumen de tu plan" })).toContainText("Mi rutina por fases");
  });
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
      if (title === 'Progreso') await page.getByRole('button', { name: 'Historial de entrenamientos', exact: true }).click();
      await expectFits(page);
    }
    await nav.getByRole("button", { name: "Rutinas", exact: true }).click();
    await page.getByRole("button", { name: /^Editar / }).first().click();
    await expect(page.getByRole("heading", { name: "Editar rutina", exact: true })).toBeVisible();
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
    if (width <= 700) {
      await nav.getByRole('button', { name: 'Más', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Ejercicios', exact: true }).click();
    } else await nav.getByRole("button", { name: "Ejercicios", exact: true }).click();
    await expectFits(page);
    await page.getByRole("button", { name: /Nuevo ejercicio/ }).click();
    await expectFits(page);
    await expect(page.getByLabel("Nombre canónico", { exact: true })).toBeVisible();
    await page.getByLabel("Nombre canónico", { exact: true }).fill("Press de prueba");
    await page.getByRole("button", { name: /Continuar/ }).click();
    await page.getByRole("button", { name: /Omitir por ahora/ }).click();
    await page.getByLabel("Pecho", { exact: true }).check();
    await page.getByRole("button", { name: /Continuar/ }).click();
    await expect(page.getByText(/recorte 9:16/)).toBeVisible();
    await page.getByRole("button", { name: "Añadir", exact: true }).first().click();
    await expect(page.getByLabel("Enlace del vídeo horizontal")).toBeVisible();
    await expectFits(page);
  });
}

test("el administrador filtra información faltante y reconoce el fallback vertical", async ({ page }) => {
  const noVideo = { ...pickerCatalog[0], id: "no-video", name: "Ejercicio sin video", videos: [] };
  const landscapeOnly = {
    ...pickerCatalog[1],
    id: "landscape-only",
    name: "Ejercicio sólo horizontal",
    videos: [{ id: "landscape", label: "Frontal", orientation: "landscape", url: "https://example.com/video.mp4" }],
  };
  await mockApi(page, { signedIn: true, admin: true, catalog: [noVideo, landscapeOnly] });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("button", { name: "Ejercicios", exact: true }).click();

  await page.getByRole("button", { name: /Nuevo ejercicio/ }).click();
  await page.getByLabel("Nombre canónico", { exact: true }).fill("Ejercicio sin video");
  await expect(page.getByText("Este ejercicio ya existe")).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar/ })).toBeDisabled();
  await page.getByRole("button", { name: /Ejercicio sin video.*Ya existe/ }).click();
  await expect(page.getByRole("heading", { name: "Editar ejercicio" })).toBeVisible();
  await page.getByRole("button", { name: "Volver al catálogo" }).click();

  const filter = page.getByLabel("Información de videos");
  await filter.selectOption("none");
  await expect(page.getByRole("heading", { name: "Ejercicio sin video" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ejercicio sólo horizontal" })).toBeHidden();

  await filter.selectOption("landscape-only");
  await expect(page.getByRole("heading", { name: "Ejercicio sólo horizontal" })).toBeVisible();
  await page.getByRole("button", { name: "Editar Ejercicio sólo horizontal" }).click();
  await page.getByRole("button", { name: /Videos/ }).click();
  await expect(page.getByText(/recorte vertical automático/)).toBeVisible();
});
