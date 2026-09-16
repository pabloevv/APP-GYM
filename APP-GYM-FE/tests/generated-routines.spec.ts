import { expect, test } from '@playwright/test';
import { generateRoutine } from '../../APP-GYM-BE/src/services/routine-generator.service.js';
import { EQUIPMENT_LABELS, TRAINING_LIBRARY } from '../../APP-GYM-BE/src/utils/training-library.js';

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
  const target = original.days[0].sections[1].exercises.find((exercise) => exercise.catalogId === 'leg-press-id');
  let data = { version: 1, activePlanId: original.id, plans: [original], progress: {
    [original.id]: { [original.days[0].id]: { exercises: [], sets: {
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
  await expect(page.getByText('SALTOS PIES JUNTOS', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('generated-preview.png'), fullPage: true });
  await page.getByRole('button', { name: 'Guardar y usar esta rutina' }).click();
  await expect(page.getByRole('heading', { name: 'Mi plan.' })).toBeVisible();
  await page.locator('.exercise-info').filter({ hasText: 'Prensa inclinada discos' }).click();
  await expect(page.locator('.ep-dialog')).toBeVisible();
  await expect(page.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('75');
  await expect(page.getByLabel('Repeticiones reales de la serie 1', { exact: true })).toHaveValue('8');
  await expect(page.getByText('Tu récord personal')).toBeVisible();
  expect(data.progress[data.activePlanId]).toBeUndefined();
  await page.screenshot({ path: testInfo.outputPath('history-recall.png'), fullPage: true });
});
