import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { utils, write } from "xlsx";
import type { CatalogExercise } from "../src/types";

const defaultPlan = JSON.parse(readFileSync(new URL("../../APP-GYM-BE/data/default-plan.json", import.meta.url), "utf8"));
const preview = readFileSync(new URL("../public/favicon.svg", import.meta.url));
const catalog: CatalogExercise[] = ["Press banca", "Remo con mancuerna", "Sentadilla"].map((name, index) => ({
  id: `catalog-${index}`, name, normalizedName: name, techniqueExplanation: "Ejercicio de prueba", techniqueSteps: [],
  recommendations: [], material: [], estimatedMinutes: 5, status: "active", aliases: [],
  muscleFocus: [], muscles: [], supportsWeight: true, weightUnit: "kg",
  videos: index === 0 ? [{ id: "drive", label: "Frontal", orientation: "landscape", url: "https://drive.google.com/file/d/test_preview/preview" }] : index === 1 ? [
    { id: "bad", label: "Frontal", orientation: "landscape", url: "https://drive.google.com/file/d/missing_preview/preview" },
    { id: "youtube", label: "Lateral", orientation: "landscape", url: "https://youtu.be/abcdefghijk" },
  ] : [],
}));

async function mockWorkspace(page: Page) {
  let data = { version: 1, plans: [structuredClone(defaultPlan)], activePlanId: defaultPlan.id, progress: {} };
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204 });
    if (path.startsWith("/drive/thumbnail/")) return route.fulfill(path.endsWith("test_preview") ? { contentType: "image/svg+xml", body: preview } : { status: 404 });
    if (path === "/auth/session") return route.fulfill({ json: { setupRequired: false, user: { id: "test", fullName: "Ana Rodríguez", username: "ana", role: "admin" } } });
    if (path === "/exercises") return route.fulfill({ json: catalog });
    if (path === "/app-data") {
      if (route.request().method() === "PUT") data = route.request().postDataJSON();
      return route.fulfill({ json: data });
    }
    return route.fulfill({ status: 404 });
  });
  await page.route("https://lh3.googleusercontent.com/**", (route) => route.fulfill({ status: 404 }));
  await page.route("https://img.youtube.com/**", (route) => route.fulfill({ contentType: "image/svg+xml", body: preview }));
  return () => data;
}

for (const width of [320, 1440]) {
  test(`miniaturas del catálogo y alternativa cuando una vista falla a ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await mockWorkspace(page);
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: width === 320 ? "Navegación móvil" : "Navegación principal" });
    if (width === 320) {
      await nav.getByRole('button', { name: 'Más', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Ejercicios', exact: true }).click();
    } else await nav.getByRole("button", { name: "Ejercicios", exact: true }).click();
    await expect(page.getByRole("article")).toHaveCount(3);
    const first = page.getByRole("img", { name: "Press banca", exact: true });
    await first.scrollIntoViewIfNeeded();
    await expect(first).toHaveAttribute("src", /test_preview/);
    await expect.poll(() => first.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const second = page.getByRole("img", { name: "Remo con mancuerna", exact: true });
    await second.scrollIntoViewIfNeeded();
    await expect(second).toHaveAttribute("src", /img.youtube.com/);
    await expect.poll(() => second.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByRole("article").filter({ hasText: "Sentadilla" })).toContainText("Sin vista previa");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("catalogo.png"), fullPage: true });
    await page.getByRole("button", { name: "Editar Press banca", exact: true }).click();
    await expect(page.getByLabel("Nombre canónico")).toHaveValue("Press banca");
  });
}

test("importa días con 6 y 8 ejercicios y conserva más de 100 series al guardar y recargar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const readSaved = await mockWorkspace(page);
  const workbook = utils.book_new();
  const headers = ["Día", "Fase", "Tipo de Entrenamiento", ...Array.from({ length: 8 }, (_, i) => [`Ejercicio ${i + 1}`, "", ""]).flat()];
  const subheaders = ["", "", "", ...Array.from({ length: 8 }, () => ["Ejercicio", "Series", "Repeticiones"]).flat()];
  const row = (day: number, count: number) => [day, "Fase 1", "Torso", ...Array.from({ length: count }, (_, i) => [`Movimiento ${i + 1}`, i === 0 ? 101 : i, "12"]).flat()];
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([headers, subheaders, row(1, 6), row(2, 8), row(3, 0)]), "Rutina");
  await page.goto("/");
  await page.getByRole('navigation', { name: 'Navegación móvil' }).getByRole('button', { name: 'Más', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Crear o importar rutina', exact: true }).click();
  await page.getByRole('button', { name: 'Importar Excel', exact: true }).click();
  await page.getByLabel("Seleccionar archivo Excel").setInputFiles({ name: "Rutina variable.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: write(workbook, { type: "buffer", bookType: "xlsx" }) });
  await expect(page.getByText("Archivo leído correctamente", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Guardar nueva rutina", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Mi plan." })).toBeVisible();
  await expect.poll(() => readSaved().plans.length).toBe(2);
  const savedPlan = readSaved().plans[1];
  expect(savedPlan.days.map((day: any) => day.sections[1].exercises.length)).toEqual([6, 8, 0]);
  expect(savedPlan.days[0].sections[1].exercises[0].sets).toBe(101);
  await page.reload();
  await expect(page.locator(".exercise-row")).toHaveCount(6);
  await page.locator(".exercise-info").first().click();
  await expect(page.getByLabel("Repeticiones reales de la serie 101", { exact: true })).toBeAttached();
  await expect(page.locator(".ep-set-card")).toHaveCount(101);
  await page.getByRole("button", { name: "Cerrar ejercicio", exact: true }).click();
  await page.getByRole("button", { name: "Día 2: Torso", exact: true }).click();
  await expect(page.locator(".exercise-row")).toHaveCount(8);
  await page.getByRole("button", { name: "Día 3: Torso", exact: true }).click();
  await expect(page.locator(".exercise-row")).toHaveCount(0);
});
