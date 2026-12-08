import { expect, test } from '@playwright/test';
import type { AppData } from '../src/lib/storage';
import type { Exercise, WorkoutDay } from '../src/types';
import { retainExerciseHistory } from '../src/lib/exercise-history';
import { addExtraWorkout, moveRecordedWorkout } from '../../shared/routine-schedule';

function fixture(): AppData {
  const exercise: Exercise = { id: 'squat', catalogId: 'squat', name: 'Sentadilla', category: 'main', sets: 3, reps: '8', restSeconds: 90,
    estimatedMinutes: 5, durationIsEstimated: true, material: ['Barra'], materialIsInferred: false, muscles: ['quads', 'glutes'], notes: null, videos: [] };
  const days: WorkoutDay[] = Array.from({ length: 14 }, (_, index) => {
    const number = index + 1;
    const isRest = ![5, 12].includes(number);
    return { id: `d${number}`, day: number, week: Math.ceil(number / 7), phase: 'Fase 1', type: isRest ? 'Descanso' : 'Cuádriceps', isRest,
      material: isRest ? [] : ['Barra'], materialIsInferred: false, estimatedMinutes: isRest ? 0 : 10, durationIsEstimated: true, muscles: isRest ? [] : ['quads', 'glutes'],
      sections: [{ id: 'main', title: 'Principal', estimatedMinutes: 5, durationIsEstimated: true, exercises: isRest ? [] : [{ ...exercise, id: `squat-${number}` }] },
        { id: 'cardio', title: 'Cardio', estimatedMinutes: 5, durationIsEstimated: true, exercises: isRest ? [] : [{ ...exercise, category: 'cardio', id: `bike-${number}`, catalogId: 'bike', name: 'Bicicleta', muscles: [] }] }] };
  });
  const data: AppData = { version: 1, activePlanId: 'p', plans: [{ id: 'p', name: 'Mi rutina', category: 'muscle', description: '', sourceFile: '', importedAt: null,
    metadata: { sheetName: '', summaryRows: [], warnings: [], estimationNote: '' }, days }], progress: { p: { d12: { exercises: ['squat-12'],
      startedAt: '2026-10-10T10:00:00Z', completedAt: '2026-10-10T10:30:00Z', sets: { 'squat-12': [
        { setNumber: 1, weight: 50, weightUnit: 'kg', actualReps: 8, rir: 2, secondsPerRep: 3, completedAt: '2026-10-10T10:05:00Z' },
      ] } } } } };
  return retainExerciseHistory(data, data);
}

for (const width of [320, 390, 1440]) {
  test(`correct wrong day and repeat selected sections on a free day (${width}px)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
    let data = fixture();
    let failOnce = width === 320;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const originalKey = data.exerciseHistory![0].eventKey;
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
      if (path === '/auth/session') return route.fulfill({ json: { setupRequired: false, user: { id: 'user', fullName: 'Test User', username: 'test', role: 'user' } } });
      if (path === '/exercises') return route.fulfill({ json: [] });
      if (path === '/app-data') return route.fulfill({ json: data });
      if (path === '/routines/p/schedule') {
        if (failOnce) { failOnce = false; return route.fulfill({ status: 503, json: { error: 'No se pudo conectar. Reintenta.' } }); }
        const action = route.request().postDataJSON();
        data = action.kind === 'move' ? moveRecordedWorkout(data, 'p', action.sourceDayId, action.targetDayId)
          : addExtraWorkout(data, 'p', action.sourceDayId, action.targetDayId, action.sectionIds, () => `extra-${Math.random()}`);
        return route.fulfill({ json: data });
      }
      return route.fulfill({ status: 404 });
    });
    await page.goto('/routines');
    await page.getByRole('button', { name: 'Organizar días de Mi rutina' }).click();
    const dialog = page.getByRole('dialog', { name: 'Organizar días de mi rutina' });
    await expect(dialog.getByLabel('Día registrado por error')).toHaveValue('d12');
    await expect(dialog.getByLabel('Día correcto')).toHaveValue('d5');
    await expect(dialog.getByRole('region', { name: 'Vista previa de los días' })).toContainText('Mover día 12 → día 5');
    await dialog.getByRole('button', { name: 'Mover entrenamiento al día correcto' }).click();
    if (width === 320) {
      await expect(dialog.getByRole('alert')).toContainText('Reintenta');
      expect(data.progress.p.d12).toBeDefined();
      await dialog.getByRole('button', { name: 'Mover entrenamiento al día correcto' }).click();
    }
    await expect(dialog).toBeHidden();
    expect(data.progress.p.d12).toBeUndefined();
    expect(data.progress.p.d5.completedAt).toBe('2026-10-10T10:30:00Z');
    expect(data.progress.p.d5.sets!['squat-5'][0]).toMatchObject({ weight: 50, actualReps: 8, rir: 2 });
    expect(data.exerciseHistory).toHaveLength(1);
    expect(data.exerciseHistory![0]).toMatchObject({ eventKey: originalKey, sourceDayId: 'd5', workout: { day: 5, week: 1 } });
    await page.reload();
    await page.getByRole('button', { name: 'Organizar días de Mi rutina' }).click();
    await expect(dialog.getByLabel('Día registrado por error')).toHaveValue('d5');
    await dialog.getByRole('tab', { name: 'Añadir día extra' }).click();
    await dialog.getByLabel('Semana del día extra').selectOption('1');
    await dialog.getByLabel('Entrenamiento a repetir').selectOption('d5');
    await dialog.getByLabel('Día libre para entrenar').selectOption('d6');
    await dialog.getByLabel('Cardio', { exact: false }).uncheck();
    const preview = dialog.getByRole('region', { name: 'Vista previa de los días' });
    await expect(preview).toContainText('Sentadilla');
    await expect(preview).not.toContainText('Bicicleta');
    await dialog.getByLabel('Principal', { exact: false }).uncheck();
    await expect(dialog.getByRole('button', { name: 'Añadir día extra', exact: true })).toBeDisabled();
    await dialog.getByLabel('Principal', { exact: false }).check();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`schedule-${width}.png`) });
    await dialog.getByRole('button', { name: 'Añadir día extra', exact: true }).click();
    await expect(dialog).toBeHidden();
    const extra = data.plans[0].days.find((day) => day.id === 'd6')!;
    expect(extra.isRest).toBe(false);
    expect(extra.extraWorkout).toEqual({ sourceDayId: 'd5', sectionIds: ['main'] });
    expect(extra.sections.find((section) => section.id === 'cardio')!.exercises).toEqual([]);
    expect(data.progress.p.d6).toBeUndefined();
    expect(data.exerciseHistory).toHaveLength(1);
    await page.reload();
    await page.goto('/plan?day=6');
    await expect(page.getByRole('heading', { name: 'Sentadilla', exact: true })).toBeVisible();
    await expect(page.getByText('Hoy toca bajar el ritmo.')).toHaveCount(0);
    const occurrence = extra.sections.find((section) => section.id === 'main')!.exercises[0];
    await page.goto(`/plan/exercise/${occurrence.id}?day=6`);
    await expect(page.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('50');
    await expect(page.getByLabel('Repeticiones reales de la serie 1', { exact: true })).toHaveValue('8');
    await expect(page.getByLabel('RIR de la serie 1', { exact: true })).toHaveValue('2');
    await expect(page.locator('.ep-personal-record')).toContainText('50 kg');
    expect(errors).toEqual([]);
  });
}
