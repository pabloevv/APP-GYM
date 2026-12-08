import { expect, test, type Page } from '@playwright/test';
import type { AppData, ExerciseHistoryEntry } from '../src/lib/storage';
import type { CatalogExercise, Exercise, WorkoutDay } from '../src/types';

const press: Exercise = { id: 'press-new', catalogId: 'press', name: 'Press banca', sets: 3, reps: '8', restSeconds: 90,
  estimatedMinutes: 5, durationIsEstimated: true, material: [], materialIsInferred: false, muscles: ['chest', 'triceps'], notes: null, videos: [] };
const row: Exercise = { ...press, id: 'row-new', catalogId: 'row', name: 'Remo', muscles: ['back', 'biceps'] };
const machine: Exercise = { ...press, id: 'machine-new', catalogId: 'machine', name: 'Press máquina' };
const squat: Exercise = { ...press, id: 'squat-new', catalogId: 'squat', name: 'Sentadilla', muscles: ['quads', 'glutes'] };
const catalog: CatalogExercise[] = [press, row, machine, squat].map((item) => ({ ...item, id: item.catalogId!, normalizedName: item.name,
  techniqueExplanation: '', techniqueSteps: [], recommendations: [], muscleFocus: [], aliases: [], status: 'active', supportsWeight: true, weightUnit: 'kg' }));

function history(exercise: Exercise, date: string, weight: number, actualReps: number, rir: number, setNumber = 1): ExerciseHistoryEntry {
  const day = Number(date.slice(8, 10));
  const week = day > 7 ? 2 : 1;
  const type = day === 3 ? 'Pierna' : day === 5 ? 'Torso B' : 'Torso A';
  return { eventKey: `${exercise.catalogId}-${date}-${setNumber}`, sessionKey: `${exercise.catalogId}-${date.slice(0, 10)}`, catalogId: exercise.catalogId, name: exercise.name,
    sourcePlanId: 'p', sourceDayId: `day-${day}`, sourceOccurrenceId: `${exercise.catalogId}-${day}`, muscles: exercise.muscles,
    workout: { planName: 'Plan', day, week, type, phase: 'Fase 1', sectionId: 'main', muscles: day === 3 ? ['quads', 'glutes'] : ['chest', 'back'] },
    setNumber, weight, actualReps, rir, weightUnit: 'kg', secondsPerRep: 3, completedAt: date };
}
function routineDay(day: number, week: number, type: string, exercises: Exercise[], id = `day-${day}`): WorkoutDay {
  return { id, day, week, phase: 'Fase 1', type, isRest: false, estimatedMinutes: 15, durationIsEstimated: true,
    material: [], materialIsInferred: false, muscles: exercises.flatMap((exercise) => exercise.muscles),
    sections: [{ id: 'main', title: 'Principal', estimatedMinutes: 15, durationIsEstimated: true,
      exercises: exercises.map((exercise) => ({ ...exercise, id: id === 'd' ? exercise.id : `${exercise.catalogId}-${day}` })) }] };
}
function fixture(): AppData {
  return { version: 1, activePlanId: 'p', progress: {}, plans: [{ id: 'p', name: 'Plan', description: '', category: 'muscle', sourceFile: '', importedAt: null,
    metadata: { sheetName: '', summaryRows: [], warnings: [], estimationNote: '' }, days: [routineDay(1, 1, 'Torso A', [press, row, machine]),
      routineDay(3, 1, 'Pierna', [squat]), routineDay(5, 1, 'Torso B', [press, row, machine]), routineDay(8, 2, 'Torso A', [press, row, machine]),
      routineDay(15, 3, 'Torso A', [press, row, machine], 'd')] }],
    exerciseHistory: [history(press, '2026-01-01T10:00:00Z', 70, 8, 1), history(press, '2026-01-08T10:00:00Z', 40, 6, 3),
      history(press, '2026-01-08T10:05:00Z', 35, 5, 4, 2), history(row, '2026-01-08T10:00:00Z', 30, 10, 2),
      history(machine, '2026-01-01T10:00:00Z', 50, 8, 2), history(machine, '2026-01-08T10:00:00Z', 55, 8, 2),
      history(squat, '2026-01-03T10:00:00Z', 200, 8, 2), history(press, '2026-01-03T10:05:00Z', 65, 8, 2),
      history(press, '2026-01-05T10:00:00Z', 45, 8, 2), history(row, '2026-01-05T10:00:00Z', 35, 8, 2)] };
}
async function mockApi(page: Page, initial = fixture()) {
  let data = initial;
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    if (path === '/auth/session') return route.fulfill({ json: { setupRequired: false, user: { id: 'user', fullName: 'Test User', username: 'test', role: 'user' } } });
    if (path === '/exercises') return route.fulfill({ json: catalog });
    if (path === '/app-data') {
      if (route.request().method() === 'PUT') data = route.request().postDataJSON();
      return route.fulfill({ json: data });
    }
    return route.fulfill({ status: 404 });
  });
  return Object.assign(() => data, { replace: (next: AppData) => { data = next; } });
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

for (const width of [320, 390, 1440]) {
  test(`routine day graphs and latest-session recall (${width}px)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
    const saved = await mockApi(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/strength-progress');
    const graph = page.locator('.routine-progress');
    await expect(graph.locator('svg')).toBeVisible();
    await expect(graph.locator('.routine-progress-legend li')).toHaveCount(3);
    await expect(graph.locator('.routine-progress-session')).toHaveCount(4);
    await expect(graph.locator('.routine-progress-session')).toContainText(['Semana 2 · Día 8 · Torso A', 'Semana 1 · Día 5 · Torso B', 'Semana 1 · Día 3 · Pierna', 'Semana 1 · Día 1 · Torso A']);
    await expect(graph.locator('.routine-progress-records')).toContainText('70 kg');
    await expect(graph.locator('.routine-progress-records')).toContainText('40 kg');
    await expect(graph.locator('.routine-progress-records')).not.toContainText('Sentadilla');
    await expect(graph.getByLabel('Seleccionar semana de progreso')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Historial completo por ejercicio' })).toHaveCount(0);
    await expect(page.getByLabel('Seleccionar ejercicio', { exact: true })).toHaveCount(0);
    await expect(graph.getByLabel('Seleccionar ejercicio de la gráfica').locator('option')).toHaveText(['Todos los ejercicios', 'Press banca', 'Remo', 'Press máquina']);
    const legend = graph.getByRole('list', { name: 'Ejercicios de la gráfica' });
    const pressToggle = legend.getByRole('button', { name: 'Filtrar ejercicio: Press banca', exact: true });
    const rowToggle = legend.getByRole('button', { name: 'Filtrar ejercicio: Remo', exact: true });
    const machineToggle = legend.getByRole('button', { name: 'Filtrar ejercicio: Press máquina', exact: true });
    const lines = graph.locator('svg > g > path');
    await expect(lines).toHaveCount(3);
    await expect(pressToggle).toHaveAttribute('aria-pressed', 'false');
    await pressToggle.click();
    await expect(lines).toHaveCount(1);
    await expect(pressToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(graph.getByRole('button', { name: /^Ver detalle: Remo/ })).toHaveCount(0);
    await expect(legend.getByRole('button')).toHaveCount(3);
    await rowToggle.click();
    await expect(lines).toHaveCount(2);
    await expect(graph.getByLabel('Seleccionar ejercicio de la gráfica')).toHaveValue('selected');
    await expect(graph.locator('.routine-progress-records')).not.toContainText('Press máquina');
    await expect(graph.getByRole('button', { name: /^Ver detalle: Press máquina/ })).toHaveCount(0);
    await noOverflow(page);
    await graph.locator('.routine-progress-chart').screenshot({ path: testInfo.outputPath(`legend-selection-${width}.png`) });
    await machineToggle.focus();
    await page.keyboard.press('Enter');
    await expect(lines).toHaveCount(3);
    await expect(machineToggle).toHaveAttribute('aria-pressed', 'true');
    await rowToggle.click();
    await expect(lines).toHaveCount(2);
    await pressToggle.click();
    await expect(lines).toHaveCount(1);
    await expect(graph.getByRole('button', { name: /^Ver detalle: Press banca/ })).toHaveCount(0);
    await machineToggle.focus();
    await page.keyboard.press('Space');
    await expect(machineToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(lines).toHaveCount(3);
    await expect(graph.getByLabel('Seleccionar ejercicio de la gráfica')).toHaveValue('all');
    await pressToggle.click();
    await rowToggle.click();
    await graph.getByRole('button', { name: 'Mostrar todos', exact: true }).click();
    await expect(lines).toHaveCount(3);
    await expect(pressToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(rowToggle).toHaveAttribute('aria-pressed', 'false');
    await graph.getByLabel('Seleccionar ejercicio de la gráfica').selectOption('catalog:press');
    await expect(graph.getByRole('button', { name: /^Ver detalle: Press banca/ })).toHaveCount(4);
    await expect(graph.locator('.routine-progress-records')).not.toContainText('Remo');
    await graph.getByRole('button', { name: /^Ver detalle: Press banca · Semana 2, día 8/ }).click();
    const detail = graph.getByRole('region', { name: 'Detalle del punto seleccionado' });
    await expect(detail).toContainText('Semana 2 · Día 8 · Torso A');
    await expect(detail).toContainText('-5 kg');
    await expect(detail.getByRole('list', { name: 'Series del punto seleccionado' }).locator('li')).toContainText(['Serie 1', 'Serie 2']);
    await expect(detail.getByRole('list').locator('li').first()).toContainText('40 kg');
    await expect(detail.getByRole('list').locator('li').last()).toContainText('35 kg');
    await expect(detail.getByRole('list').locator('li').first().locator('dd')).toHaveText(['40 kg', '6', '3']);
    await expect(detail.getByRole('list').locator('li').last().locator('dd')).toHaveText(['35 kg', '5', '4']);
    const firstPoint = graph.getByRole('button', { name: /^Ver detalle: Press banca · Semana 1, día 1/ });
    await firstPoint.focus();
    await page.keyboard.press('Enter');
    await expect(detail).toContainText('Primera sesión registrada');
    await expect(detail).toContainText('70 kg');
    await expect(firstPoint).toHaveAttribute('aria-pressed', 'true');
    // This exercise was absent on an intervening day; its two real occurrences remain connected.
    await graph.getByLabel('Seleccionar ejercicio de la gráfica').selectOption('all');
    const machineLine = graph.locator('svg > g').filter({ has: page.locator('g[role="button"][aria-label^="Ver detalle: Press máquina"]') }).locator('path');
    await expect(machineLine).toHaveAttribute('d', /M[^M]*L/);
    await graph.getByLabel('Seleccionar trabajo del día').selectOption({ label: 'Pierna' });
    await expect(graph.locator('.routine-progress-legend li')).toHaveText(['Sentadilla']);
    await expect(graph.getByLabel('Seleccionar ejercicio de la gráfica').locator('option')).toHaveText(['Todos los ejercicios', 'Sentadilla']);
    await graph.getByLabel('Seleccionar trabajo del día').selectOption({ label: 'Torso A' });
    await expect(graph.locator('.routine-progress-context')).toContainText('Torso A · Todas las semanas');
    await expect(graph.locator('.routine-progress-session')).toHaveCount(4);
    await graph.getByLabel('Seleccionar ejercicio de la gráfica').selectOption('catalog:press');
    await graph.getByRole('button', { name: /^Ver detalle: Press banca · Semana 2, día 8/ }).click();
    await noOverflow(page);
    await expect(page.getByRole('navigation', { name: width < 600 ? 'Navegación móvil' : 'Navegación principal' })).toBeVisible();
    await graph.screenshot({ path: testInfo.outputPath(`routine-progress-${width}.png`) });

    await page.goto('/plan/exercise/press-new?day=15');
    await expect(page.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('40');
    await expect(page.getByLabel('Repeticiones reales de la serie 1', { exact: true })).toHaveValue('6');
    await expect(page.getByLabel('RIR de la serie 1', { exact: true })).toHaveValue('3');
    await expect(page.getByLabel('Peso de la serie 2', { exact: true })).toHaveValue('35');
    await expect(page.getByLabel('Peso de la serie 3', { exact: true })).toHaveValue('');
    await expect(page.locator('.ep-personal-record')).toContainText('70 kg');
    await expect(page.locator('.ep-set-reference').first()).toContainText('Última sesión');
    await noOverflow(page);
    await page.getByLabel('Peso de la serie 1', { exact: true }).fill('42');
    await page.getByLabel('Repeticiones reales de la serie 1', { exact: true }).fill('7');
    await page.getByLabel('RIR de la serie 1', { exact: true }).fill('2');
    await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
    await expect.poll(() => saved().progress.p?.d?.sets?.['press-new']?.[0]?.weight).toBe(42);
    await page.reload();
    await expect(page.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('42');
    await expect(page.getByLabel('Repeticiones reales de la serie 1', { exact: true })).toHaveValue('7');
    await expect(page.getByLabel('RIR de la serie 1', { exact: true })).toHaveValue('2');
    expect(saved().exerciseHistory).toHaveLength(10);
    expect(saved().progress.p.d.sets!['press-new'][0].completedAt).toBeUndefined();
    await expect(page.locator('.ep-personal-record')).toContainText('70 kg');
    await page.getByRole('button', { name: 'Completar serie 1', exact: true }).click();
    await expect.poll(() => saved().exerciseHistory?.length).toBe(11);
    // The following session has a new pending workspace and the completed history intact.
    saved.replace({ ...saved(), progress: {} });
    await page.reload();
    await expect(page.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('42');
    await expect(page.getByLabel('Repeticiones reales de la serie 1', { exact: true })).toHaveValue('7');
    await expect(page.getByLabel('RIR de la serie 1', { exact: true })).toHaveValue('2');
    await expect(page.getByLabel('Peso de la serie 2', { exact: true })).toHaveValue('');
    await expect(page.locator('.ep-personal-record')).toContainText('70 kg');
    await page.locator('.ep-performance').screenshot({ path: testInfo.outputPath(`last-session-${width}.png`) });
    expect(errors).toEqual([]);
  });
}

test('invalid history response preserves navigation and retry recovers the chart', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await mockApi(page);
  let invalid = true;
  await page.route('**/api/v1/app-data', (route) => route.fulfill({ json: invalid ? { ...fixture(), exerciseHistory: [{ weight: 'bad' }] } : fixture() }));
  await page.goto('/strength-progress');
  await expect(page.getByRole('alert')).toContainText('no son válidos');
  await expect(page.getByRole('navigation', { name: 'Navegación de recuperación' })).toBeVisible();
  await noOverflow(page);
  invalid = false;
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.locator('.routine-progress svg')).toBeVisible();
});

test('archived routine remains available with week and day labels', async ({ page }) => {
  const data = fixture();
  data.exerciseHistory!.forEach((entry) => { entry.sourcePlanId = 'archived'; entry.workout!.planName = 'Rutina anterior'; });
  await mockApi(page, data);
  await page.goto('/strength-progress');
  const graph = page.locator('.routine-progress');
  await expect(graph.getByRole('status')).toContainText('Aún no hay series');
  await graph.getByLabel('Seleccionar rutina de progreso').selectOption('archived');
  await expect(graph.locator('svg')).toBeVisible();
  await expect(graph.locator('.routine-progress-session')).toHaveCount(4);
  await expect(graph.locator('.routine-progress-records')).toContainText('Semana 2 · Día 8');
});
