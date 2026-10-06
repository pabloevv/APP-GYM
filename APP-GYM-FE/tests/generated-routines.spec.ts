import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { generateRoutine } from '../../APP-GYM-BE/src/services/routine-generator.service.js';
import { EQUIPMENT, EQUIPMENT_LABELS, TRAINING_LIBRARY } from '../../APP-GYM-BE/src/utils/training-library.js';

test('profile preferences, generated preview and cross-plan set recall', async ({ page }, testInfo) => {
  let profile = { userId: 'user', birthDate: '1995-01-01', gender: null, heightCm: 180, weightKg: 80, weightUnit: 'kg',
    trainingDaysPerWeek: 3, experienceLevel: 'intermediate', fitnessGoal: 'recomposition', athleticGoal: 'none',
    reduceBodyFat: false, availableEquipment: ['bands', 'leg-press', 'court'], sportDays: [], notes: '' };
  const catalog = TRAINING_LIBRARY.map((template, index) => ({
    id: template.key === 'leg-press' ? 'leg-press-id' : `catalog-${index}`,
    name: template.catalogNames[0], status: 'active', aliases: [],
    videos: [{ id: `video-${index}`, label: 'Demostración', url: `https://video.test/${index}`, orientation: 'portrait' }],
    material: template.equipment.map((key) => EQUIPMENT_LABELS[key]), muscles: template.muscles,
    techniqueSteps: template.techniqueSteps,
  }));
  const original = generateRoutine({ profile, catalog, weeks: 1 });
  const targetDay = original.days.find((day) => day.sections[1].exercises.some((exercise) => exercise.catalogId === 'leg-press-id'));
  const target = targetDay.sections[1].exercises.find((exercise) => exercise.catalogId === 'leg-press-id');
  let data = { version: 1, activePlanId: original.id, plans: [original], progress: {
    [original.id]: { [targetDay.id]: { exercises: [], sets: {
      [target.id]: [{ setNumber: 1, actualReps: 8, weight: 75, weightUnit: 'kg', rir: 2, secondsPerRep: 3, completedAt: '2026-09-01T12:00:00Z' }],
    } } },
  } };
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    if (path === '/auth/session') return route.fulfill({ json: { setupRequired: false, user: { id: 'user', fullName: 'Training User', username: 'training', role: 'user' } } });
    if (path === '/app-data') {
      if (route.request().method() === 'PUT') data = route.request().postDataJSON();
      return route.fulfill({ json: data });
    }
    if (path === '/exercises') return route.fulfill({ json: catalog });
    if (path === '/user/profile') {
      if (route.request().method() === 'PUT') profile = { ...profile, ...route.request().postDataJSON() };
      return route.fulfill({ json: { profile, injuries: [], muscles: [], weightHistory: [] } });
    }
    if (path === '/routines/generate') return route.fulfill({ json: generateRoutine({ profile, catalog, weeks: route.request().postDataJSON().weeks }) });
    return route.fulfill({ status: 404 });
  });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  await nav.getByRole('button', { name: 'Mis rutinas', exact: true }).click();
  await page.getByRole('button', { name: 'Mi perfil físico y entrenamiento' }).click();
  await page.getByLabel('Objetivo deportivo adicional').selectOption('volleyball');
  await page.getByLabel('Incluir reducción de grasa como objetivo').check();
  await page.getByRole('button', { name: 'Guardar toda la información' }).click();
  await expect.poll(() => profile.athleticGoal).toBe('volleyball');
  await nav.getByRole('button', { name: 'Mis rutinas', exact: true }).click();
  await page.getByRole('button', { name: 'Crear rutina paso a paso' }).click();
  await page.getByRole('button', { name: /Siguiente: Fisiología/ }).click();
  await page.getByRole('button', { name: /Siguiente: Equipamiento/ }).click();
  await page.getByRole('button', { name: /Siguiente: Duración/ }).click();
  await page.getByLabel('Semanas del plan').fill('1');
  await page.getByRole('button', { name: 'Generar vista previa' }).click();
  await expect(page.getByRole('heading', { name: 'Voleibol · Fuerza y atletismo' })).toBeVisible();
  await page.getByRole('tab', { name: /^Mié/ }).click();
  await expect(page.getByText('SALTOS PIES JUNTOS', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('generated-preview.png'), fullPage: true });
  await page.getByRole('button', { name: 'Guardar y usar esta rutina' }).click();
  await expect(page.getByRole('heading', { name: 'Mi plan.' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`^Día ${targetDay.day}:`) }).click();
  await page.locator('.exercise-info').filter({ hasText: 'Prensa inclinada discos' }).click();
  await expect(page.locator('.ep-dialog')).toBeVisible();
  await expect(page.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('75');
  await expect(page.getByLabel('Repeticiones reales de la serie 1', { exact: true })).toHaveValue('8');
  await expect(page.getByText('Tu récord personal')).toBeVisible();
  expect(data.progress[data.activePlanId]).toBeUndefined();
  await page.screenshot({ path: testInfo.outputPath('history-recall.png'), fullPage: true });
});

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
  expect(dimensions.body).toBeLessThanOrEqual(dimensions.viewport + 1);
}

// An optional, read-only DB catalog snapshot lets the same browser checks run
// against the real canonical exercise names and currently associated videos.
const splitCatalog = process.env.ROUTINE_TEST_CATALOG_PATH
  ? JSON.parse(readFileSync(process.env.ROUTINE_TEST_CATALOG_PATH, 'utf8'))
  : TRAINING_LIBRARY.map((template, index) => ({
    id: `catalog-${index}`, name: template.catalogNames[0], status: 'active', aliases: [],
    videos: [{ id: `video-${index}`, label: 'Demostración', url: `https://video.test/${index}`, orientation: 'portrait' }],
    material: template.equipment.map((key) => EQUIPMENT_LABELS[key]), muscles: template.muscles,
    techniqueSteps: template.techniqueSteps,
  }));

for (const width of [320, 390, 1440]) for (const count of [3, 4]) {
  test(`Nueva Rutina shows complementary upper sessions with videos (${count} days, ${width}px)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
    let profile = { userId: 'user', birthDate: '1995-01-01', gender: null, heightCm: 180, weightKg: 80, weightUnit: 'kg',
      trainingDaysPerWeek: count, experienceLevel: 'intermediate', fitnessGoal: 'muscle', athleticGoal: 'none',
      reduceBodyFat: false, availableEquipment: EQUIPMENT, sportDays: [], notes: '' };
    const original = generateRoutine({ profile, catalog: splitCatalog, weeks: 1 });
    let data = { version: 1, activePlanId: original.id, plans: [original], progress: {} };
    let preview = original;
    let missingVideos = width === 320 && count === 4;
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
      if (path === '/auth/session') return route.fulfill({ json: { setupRequired: false, user: { id: 'user', fullName: 'Training User', username: 'training', role: 'user' } } });
      if (path === '/app-data') {
        if (route.request().method() === 'PUT') data = route.request().postDataJSON();
        return route.fulfill({ json: data });
      }
      if (path === '/exercises') return route.fulfill({ json: splitCatalog });
      if (path === '/user/profile') {
        if (route.request().method() === 'PUT') profile = { ...profile, ...route.request().postDataJSON() };
        return route.fulfill({ json: { profile, injuries: [], muscles: [], weightHistory: [] } });
      }
      if (path === '/routines/generate') {
        try {
          preview = generateRoutine({ profile, weeks: route.request().postDataJSON().weeks,
            catalog: missingVideos ? splitCatalog.map((exercise) => ({ ...exercise, videos: [{ url: '' }] })) : splitCatalog });
          return route.fulfill({ json: preview });
        } catch (error) {
          missingVideos = false;
          return route.fulfill({ status: 400, json: { error: error.message } });
        }
      }
      return route.fulfill({ status: 404 });
    });
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: width < 600 ? 'Navegación móvil' : 'Navegación principal' });
    await nav.getByRole('button', { name: width < 600 ? 'Rutinas' : 'Mis rutinas', exact: true }).click();
    await page.getByRole('button', { name: 'Nueva rutina', exact: true }).click();
    await expect(page.getByRole('button', { name: /Generador inteligente/ })).toBeVisible();
    await page.getByRole('button', { name: /Siguiente: Fisiología/ }).click();
    await expectNoHorizontalOverflow(page);
    await page.getByRole('button', { name: /Siguiente: Equipamiento/ }).click();
    await page.getByRole('button', { name: /Siguiente: Duración/ }).click();
    await page.getByLabel('Semanas del plan').fill('2');
    await page.getByRole('button', { name: 'Generar vista previa' }).click();
    if (width === 320 && count === 4) {
      await expect(page.locator('.wizard-error-banner')).toContainText('catálogo');
      await expect(nav).toBeVisible();
      await expect(page.getByRole('button', { name: 'Generar vista previa' })).toBeEnabled();
      await expectNoHorizontalOverflow(page);
      await page.getByRole('button', { name: 'Generar vista previa' }).click();
    }
    await expect(page.getByRole('heading', { name: 'Tren superior · Empuje', exact: true })).toBeVisible();
    const upper = preview.days.filter((day) => day.week === 1 && day.type.startsWith('Tren superior'));
    const [push, pull] = upper;
    const mainNames = (day) => day.sections[1].exercises.map((exercise) => exercise.name);
    expect(mainNames(push).some((name) => mainNames(pull).includes(name))).toBe(false);
    for (const exercise of push.sections[1].exercises) {
      await expect(page.locator('.wizard-day-panel').getByText(exercise.name, { exact: true })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath('push-preview.png'), fullPage: true });
    await page.getByRole('tab', { name: count === 3 ? /^Vie/ : /^Jue/ }).click();
    await expect(page.getByRole('heading', { name: 'Tren superior · Tracción', exact: true })).toBeVisible();
    for (const exercise of pull.sections[1].exercises) {
      await expect(page.locator('.wizard-day-panel').getByText(exercise.name, { exact: true })).toBeVisible();
    }
    for (const exercise of preview.days.flatMap((day) => day.sections.flatMap((section) => section.exercises))) {
      expect(exercise.videos.length).toBeGreaterThan(0);
      expect(exercise.videos.every((video) => ['http:', 'https:'].includes(new URL(video.url).protocol))).toBe(true);
    }
    await expect(nav).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath('pull-preview.png'), fullPage: true });
    await page.getByRole('button', { name: 'Guardar y usar esta rutina' }).click();
    await expect(page.getByRole('heading', { name: 'Mi plan.' })).toBeVisible();
    await expect.poll(() => data.activePlanId).toBe(preview.id);
    await page.getByRole('button', { name: new RegExp(`^Día ${pull.day}:`) }).click();
    for (const exercise of pull.sections[1].exercises) {
      await expect(page.locator('.exercise-info').filter({ hasText: exercise.name })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
    expect(pageErrors).toEqual([]);
  });
}
