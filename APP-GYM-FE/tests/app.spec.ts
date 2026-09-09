import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const originalWorkbook = resolve(
  process.cwd(),
  "Plan_Grefg_84_Dias_Ejercicios_Exactos_Series_y_Repeticiones.xlsx",
);
const firstExercise = "Press banca horizontal";

async function navigate(page: Page, name: string, mobile = false) {
  await page
    .getByRole("navigation", {
      name: mobile ? "Navegación móvil" : "Navegación principal",
    })
    .getByRole("button", { name, exact: true })
    .click();
}

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
  expect(dimensions.body).toBeLessThanOrEqual(dimensions.viewport + 1);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mi plan." })).toBeVisible();
});

test("recorre semanas, calendario, secciones y el historial inicial", async ({
  page,
}) => {
  await expect(
    page.getByRole("button", { name: "Semana anterior", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Día 1: Fuerza torso", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "Semana siguiente", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Día 8: Fuerza torso", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "Semana anterior", exact: true })
    .click();

  await page
    .getByRole("button", { name: "Ver plan completo", exact: true })
    .click();
  const calendar = page.getByRole("dialog", { name: "Tu plan completo" });
  await expect(
    calendar.getByRole("heading", { name: "Semana 12", exact: true }),
  ).toBeAttached();
  await expect(
    calendar.getByRole("button", { name: /^Día \d+, / }),
  ).toHaveCount(84);
  await calendar
    .getByRole("combobox", { name: "Filtrar días del calendario" })
    .selectOption("completed");
  await expect(
    calendar.getByText(
      "Aún no hay días completados. Tu primer paso te espera.",
    ),
  ).toBeVisible();
  await calendar
    .getByRole("combobox", { name: "Filtrar días del calendario" })
    .selectOption("all");
  await calendar
    .getByRole("button", { name: "Día 3, Fuerza pierna", exact: true })
    .click();
  await expect(calendar).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Prensa de poleas", exact: true }),
  ).toBeVisible();

  await page.getByRole("tab", { name: /Calentamiento/ }).click();
  await expect(page.getByRole("tabpanel")).toContainText(
    "Tu Excel no incluye ejercicios de calentamiento.",
  );
  await page.getByRole("tab", { name: /Vuelta a la calma/ }).click();
  await expect(page.getByRole("tabpanel")).toContainText(
    "Tu Excel no incluye ejercicios de vuelta a la calma.",
  );
  await page.getByRole("tab", { name: /Principal/ }).click();
  await expect(
    page.getByRole("heading", { name: "Prensa de poleas", exact: true }),
  ).toBeVisible();

  await navigate(page, "Mi progreso");
  await expect(
    page.getByRole("heading", { name: "Tu historial", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Tu historia está por empezar." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ver día 2", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Hoy toca bajar el ritmo." }),
  ).toBeVisible();
});

test("conserva ejercicios y días completados después de recargar", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: `Completar ${firstExercise}`, exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: `Desmarcar ${firstExercise}`,
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: `Desmarcar ${firstExercise}`,
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");

  await page
    .getByRole("button", { name: "Finalizar sesión", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "¡Buen trabajo!" })
    .getByRole("button", { name: "Confirmar y guardar" })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Día 1: Fuerza torso, completado",
      exact: true,
    }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: "Día 1: Fuerza torso, completado",
      exact: true,
    }),
  ).toBeVisible();

  await navigate(page, "Mi progreso");
  const historyDay = page.getByRole("button", {
    name: /^Día 1 · Fuerza torso/,
  });
  await expect(historyDay).toBeVisible();
  await page
    .getByRole("button", { name: "Ver calendario", exact: true })
    .click();
  const calendar = page.getByRole("dialog", { name: "Tu plan completo" });
  await calendar
    .getByRole("combobox", { name: "Filtrar días del calendario" })
    .selectOption("completed");
  await expect(
    calendar.getByRole("button", {
      name: "Día 1, Fuerza torso, completado",
      exact: true,
    }),
  ).toBeEnabled();
  await calendar
    .getByRole("button", {
      name: "Día 1, Fuerza torso, completado",
      exact: true,
    })
    .click();
  await expect(
    page.getByText("¡Sesión completada!", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Desmarcar / })).toHaveCount(
    7,
  );
});

test("importa el Excel original como otra rutina y conserva nombre, objetivo y biblioteca", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Importar rutina", exact: true })
    .first()
    .click();
  await page
    .getByLabel("Seleccionar archivo Excel")
    .setInputFiles(originalWorkbook);
  await expect(
    page.getByText("Archivo leído correctamente", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Plan_Grefg_84_Dias_Ejercicios_Exactos_Series_y_Repeticiones.xlsx",
      { exact: true },
    ),
  ).toBeVisible();
  await page
    .getByLabel("Nombre de la rutina")
    .fill("Mi rutina importada de casa");
  await page.getByLabel("Objetivo", { exact: true }).selectOption("home");
  await page
    .getByText("Vista previa y datos del archivo", { exact: true })
    .click();
  await expect(page.getByText("Día 7", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Guardar nueva rutina", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Resumen de tu plan" }),
  ).toContainText("Mi rutina importada de casa");
  await expect(
    page.getByRole("region", { name: "Resumen de tu plan" }),
  ).toContainText("Entrenar en casa");

  await page.reload();
  await expect(
    page.getByRole("region", { name: "Resumen de tu plan" }),
  ).toContainText("Mi rutina importada de casa");
  await navigate(page, "Mis rutinas");
  await expect(page.getByRole("article")).toHaveCount(2);
  const imported = page
    .getByRole("article")
    .filter({
      has: page.getByRole("heading", {
        name: "Mi rutina importada de casa",
        exact: true,
      }),
    });
  await expect(imported).toContainText("Entrenar en casa");
  await expect(imported).toContainText("84 DÍAS");
  await expect(imported).toContainText("Plan activo");
  await page
    .getByRole("button", { name: "Entrenar en casa", exact: true })
    .click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(imported).toBeVisible();
  await page.getByLabel("Buscar rutina", { exact: true }).fill("no existe");
  await expect(
    page.getByText("No hay rutinas con estos filtros.", { exact: false }),
  ).toBeVisible();
  await page.getByLabel("Buscar rutina", { exact: true }).clear();
  await imported
    .getByRole("button", { name: "Continuar mi plan", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: `Ver vídeo de ${firstExercise}`,
      exact: true,
    }),
  ).toBeVisible();
});

test("rechaza un .xlsx corrupto sin crear rutinas y permite corregir el archivo", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Importar rutina", exact: true })
    .first()
    .click();
  await page.getByLabel("Seleccionar archivo Excel").setInputFiles({
    name: "corrupto.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from("este archivo no contiene un libro Excel"),
  });
  await expect(page.getByRole("alert")).toContainText(
    /xlsx válido|Excel válido|abrir el Excel/i,
  );
  await expect(
    page.getByRole("button", { name: "Guardar nueva rutina", exact: true }),
  ).toBeHidden();
  await navigate(page, "Mis rutinas");
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("button", { name: "Nueva rutina", exact: true }).click();
  await page
    .getByLabel("Seleccionar archivo Excel")
    .setInputFiles(originalWorkbook);
  await expect(
    page.getByText("Archivo leído correctamente", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Guardar nueva rutina", exact: true }),
  ).toBeEnabled();
});

test("abre ejercicios sin vídeo, guarda dos vistas y permite elegirlas después de recargar", async ({
  page,
}) => {
  // Intercept the supplied URLs: this verifies editing and persistence without downloading videos.
  await page.route("https://media.example.test/**", (route) =>
    route.fulfill({ status: 200, contentType: "video/mp4", body: "" }),
  );
  await page
    .getByRole("button", { name: `Ver vídeo de ${firstExercise}`, exact: true })
    .click();
  const player = page.getByRole("dialog", { name: firstExercise, exact: true });
  await expect(
    player.getByRole("heading", { name: "Añade el vídeo de este ejercicio" }),
  ).toBeVisible();
  await expect(player.locator("video, iframe")).toHaveCount(0);
  await player
    .getByRole("button", { name: "Añadir vídeo", exact: true })
    .click();
  await player.getByLabel("Nombre de la vista").fill("Frontal");
  await player
    .getByLabel("Enlace del vídeo")
    .fill("https://media.example.test/press-frontal.mp4");
  await player.getByLabel("Formato del vídeo").selectOption("portrait");
  await player
    .getByRole("button", { name: "Guardar vista", exact: true })
    .click();
  await expect(
    player
      .getByRole("group", { name: "Ángulo del vídeo" })
      .getByRole("button", { name: "Frontal", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(player.locator("video")).toHaveAttribute(
    "src",
    "https://media.example.test/press-frontal.mp4",
  );

  await player
    .getByRole("button", { name: "Añadir otra vista", exact: true })
    .click();
  await player.getByLabel("Nombre de la vista").fill("Lateral");
  await player
    .getByLabel("Enlace del vídeo")
    .fill("https://media.example.test/press-lateral.webm");
  await player.getByLabel("Formato del vídeo").selectOption("landscape");
  await player
    .getByRole("button", { name: "Guardar vista", exact: true })
    .click();
  await expect(
    player.getByRole("button", { name: "Lateral", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    player.getByText("Vídeo horizontal", { exact: true }),
  ).toBeVisible();
  await player
    .getByRole("button", { name: "Cerrar ejercicio", exact: true })
    .click();
  await page.reload();
  await page
    .getByRole("button", { name: `Ver vídeo de ${firstExercise}`, exact: true })
    .click();
  await expect(
    player
      .getByRole("group", { name: "Ángulo del vídeo" })
      .getByRole("button", { name: "Frontal", exact: true }),
  ).toBeVisible();
  await expect(
    player.getByRole("button", { name: "Lateral", exact: true }),
  ).toBeVisible();
  await player.getByRole("button", { name: "Lateral", exact: true }).click();
  await expect(player.locator("video")).toHaveAttribute(
    "src",
    "https://media.example.test/press-lateral.webm",
  );
  await player
    .getByRole("group", { name: "Ángulo del vídeo" })
    .getByRole("button", { name: "Frontal", exact: true })
    .click();
  await expect(player.locator("video")).toHaveAttribute(
    "src",
    "https://media.example.test/press-frontal.mp4",
  );
  await expect(
    player.getByText("Vídeo vertical", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(player).toBeHidden();
});

test("permite completar una sección vacía y conserva sus indicaciones y duración", async ({
  page,
}) => {
  await page.getByRole("tab", { name: /Calentamiento/ }).click();
  await page
    .getByRole("button", { name: "Añadir ejercicio", exact: true })
    .click();
  const editor = page.getByRole("dialog", { name: "Añadir a Calentamiento" });
  await editor.getByLabel("Nombre del ejercicio").fill("Mi calentamiento");
  await editor.getByLabel("Series", { exact: true }).fill("2");
  await editor.getByLabel("Repeticiones", { exact: true }).fill("10");
  await editor.getByLabel("Descanso (segundos)").fill("30");
  await editor.getByLabel("Duración estimada (min)").fill("8");
  await editor.getByRole("button", { name: "Guardar ejercicio" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("8 min estimados");
  await expect(
    page.getByText("43 min estimados*", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: /Calentamiento/ }).click();
  await expect(
    page.getByRole("heading", { name: "Mi calentamiento", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Ver vídeo de Mi calentamiento" })
    .click();
  const player = page.getByRole("dialog", { name: "Mi calentamiento" });
  await expect(player.locator("dl")).toContainText("2");
  await expect(player.locator("dl")).toContainText("10");
  await expect(player.locator("dl")).toContainText("30");
});

test("mantiene la edición del vídeo si el navegador no permite guardar", async ({
  page,
}) => {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    };
  });
  await page
    .getByRole("button", { name: `Ver vídeo de ${firstExercise}`, exact: true })
    .click();
  const player = page.getByRole("dialog", { name: firstExercise, exact: true });
  await player
    .getByRole("button", { name: "Añadir vídeo", exact: true })
    .click();
  await player
    .getByLabel("Enlace del vídeo")
    .fill("https://media.example.test/press.mp4");
  await player
    .getByRole("button", { name: "Guardar vista", exact: true })
    .click();
  await expect(player.getByRole("alert")).toContainText("No se pudo guardar");
  await expect(player.getByLabel("Enlace del vídeo")).toHaveValue(
    "https://media.example.test/press.mp4",
  );
  await expect(player.locator("video")).toHaveCount(0);
  await expect(
    player.getByRole("button", { name: "Guardar vista", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await page
    .getByRole("button", { name: `Ver vídeo de ${firstExercise}`, exact: true })
    .click();
  await expect(player.locator("video")).toHaveCount(0);
});

test.describe("móvil de 390 px", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("mantiene plan, calendario, vídeos, biblioteca e importación dentro de la pantalla", async ({
    page,
  }) => {
    await expectNoHorizontalOverflow(page);
    await page
      .getByRole("button", { name: "Ver plan completo", exact: true })
      .click();
    const calendar = page.getByRole("dialog", { name: "Tu plan completo" });
    await expect(calendar).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await calendar.getByRole("button", { name: "Cerrar", exact: true }).click();
    await page
      .getByRole("button", {
        name: `Ver vídeo de ${firstExercise}`,
        exact: true,
      })
      .click();
    const player = page.getByRole("dialog", {
      name: firstExercise,
      exact: true,
    });
    await expect(player).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await player
      .getByRole("button", { name: "Añadir vídeo", exact: true })
      .click();
    await expect(player.getByLabel("Formato del vídeo")).toHaveValue(
      "portrait",
    );
    await expectNoHorizontalOverflow(page);
    await player
      .getByRole("button", { name: "Cerrar ejercicio", exact: true })
      .click();
    await navigate(page, "Mis rutinas", true);
    await expect(
      page.getByRole("heading", { name: "Mis rutinas." }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await navigate(page, "Mi progreso", true);
    await expect(
      page.getByRole("heading", { name: "Mi progreso." }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await navigate(page, "Importar", true);
    await expect(
      page.getByRole("heading", { name: "De Excel a entrenamiento." }),
    ).toBeVisible();
    await page
      .getByLabel("Seleccionar archivo Excel")
      .setInputFiles(originalWorkbook);
    await expect(page.getByLabel("Nombre de la rutina")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
