import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { ROUTINE_FILE_EXAMPLE, validateRoutineFile, type RoutineFile } from '../../shared/routine-transfer';
import { parseRoutineWorkbook, routineWorkbookBytes } from '../src/lib/routine-files';

const admin = { id: 'admin-id', username: 'admin', fullName: 'Admin Test', role: 'admin' };
const member = { id: 'member-id', username: 'miembro', fullName: 'Usuario Destinatario', role: 'user', isActive: true, createdAt: '2026-09-01' };
const original = validateRoutineFile({ ...structuredClone(ROUTINE_FILE_EXAMPLE), name: 'Rutina actual' });
const variable = structuredClone(ROUTINE_FILE_EXAMPLE);
variable.name = 'Plan IA variable';
variable.days[0].sections[0].exercises = Array.from({ length: 9 }, (_, index) => ({ name: `Ejercicio personalizado ${index + 1}`, sets: index + 1, reps: `${index + 2}-${index + 5}` }));

async function mockApi(page: Page) {
  const routines = [{ id: 'original', file: original, isActive: true }];
  const uploads: { id: string; routine: RoutineFile; makeActive: boolean; sourceFile: string }[] = [];
  let failAssignment = false;
  let badExport = false;
  const detail = () => ({ userId: member.id, summary: {
    status: 'in-progress', routineCount: routines.length, activeRoutineId: routines.find((routine) => routine.isActive)!.id,
    activeRoutineName: routines.find((routine) => routine.isActive)!.file.name, trainingDays: routines.length * 2,
    completedDays: 1, inProgressDays: 0, lastActivityAt: '2026-10-12T15:00:00Z',
  }, routines: routines.map((routine) => ({ id: routine.id, name: routine.file.name, isActive: routine.isActive,
    trainingDays: 2, completedDays: routine.id === 'original' ? 1 : 0, inProgressDays: 0,
    lastActivityAt: routine.id === 'original' ? '2026-10-12T15:00:00Z' : null,
    days: routine.file.days.map((day) => ({ id: `${routine.id}-day-${day.day}`, day: day.day, week: day.week || 1, type: day.type,
      status: day.isRest ? 'rest' : routine.id === 'original' && day.day === 1 ? 'completed' : 'not-started',
      exerciseCount: day.sections.reduce((sum, section) => sum + section.exercises.length, 0), completedExercises: 0, completedSets: 0,
      startedAt: null, completedAt: routine.id === 'original' && day.day === 1 ? '2026-10-12T15:00:00Z' : null,
      lastActivityAt: routine.id === 'original' && day.day === 1 ? '2026-10-12T15:00:00Z' : null,
    })),
  })) });
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/auth/session') return route.fulfill({ json: { setupRequired: false, user: admin } });
    if (path === '/admin/users') return route.fulfill({ json: [{ ...member, training: detail().summary }] });
    if (path === `/admin/users/${member.id}/training`) return route.fulfill({ json: detail() });
    if (path === `/admin/users/${member.id}/routines` && route.request().method() === 'POST') {
      if (failAssignment) return route.fulfill({ status: 503, json: { error: 'No se pudo guardar. Reintenta.' } });
      const payload = route.request().postDataJSON();
      uploads.push({ id: member.id, ...payload });
      if (payload.makeActive) routines.forEach((routine) => { routine.isActive = false; });
      const id = `assigned-${uploads.length}`;
      routines.push({ id, file: payload.routine, isActive: payload.makeActive });
      return route.fulfill({ status: 201, json: { userId: member.id, routineId: id } });
    }
    if (path.endsWith('/export')) {
      const id = path.split('/').at(-2);
      const routine = routines.find((item) => item.id === id);
      return route.fulfill({ json: badExport ? { userId: member.id, routine: {} } : { userId: member.id, routine: routine?.file } });
    }
    return route.fulfill({ status: 404 });
  });
  return { uploads, failAssignment: (value: boolean) => { failAssignment = value; }, badExport: (value: boolean) => { badExport = value; } };
}
async function openTransfer(page: Page) {
  await page.goto('/admin/management');
  await page.getByRole('button', { name: 'Ver rutinas y avance' }).click();
  await page.getByText('Asignar rutina a @miembro', { exact: true }).click();
  await expect(page.getByLabel('Archivo de rutina para miembro')).toBeVisible();
}

for (const width of [320, 390, 1440]) {
  test(`editable AI prompt, JSON preview and user assignment at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const api = await mockApi(page);
    await openTransfer(page);
    await page.getByText('Preparar prompt para IA', { exact: true }).click();
    const prompt = page.getByLabel('Prompt para miembro');
    const customPrompt = (await prompt.inputValue()).replace('Objetivo: ganar fuerza.', 'Objetivo: fuerza personalizada con 9 ejercicios el primer día.');
    await prompt.fill(customPrompt);
    await prompt.blur();
    // Reopening the screen preserves this user's edited prompt.
    await openTransfer(page);
    await page.getByText('Preparar prompt para IA', { exact: true }).click();
    await expect(prompt).toHaveValue(customPrompt);
    const jsonTemplateDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar ejemplo JSON' }).click();
    const template = await jsonTemplateDownload;
    const templatePath = testInfo.outputPath('example.json');
    await template.saveAs(templatePath);
    expect(validateRoutineFile(JSON.parse(readFileSync(templatePath, 'utf8'))).days).toHaveLength(3);
    const input = page.getByLabel('Archivo de rutina para miembro');
    await input.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') });
    await expect(page.getByRole('alert')).toContainText('name');
    expect(api.uploads).toHaveLength(0);
    await input.setInputFiles({ name: 'ai-variable.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(variable)) });
    await expect(page.getByRole('heading', { name: 'Revisar antes de asignar' })).toBeVisible();
    await page.getByText('Día 1 · Tren superior · 9 ejercicios', { exact: true }).click();
    await expect(page.getByText('Ejercicio personalizado 9 · 9 series · 10-13', { exact: true })).toBeVisible();
    await page.getByLabel('Nombre de la rutina a asignar').fill('Rutina personalizada de miembro');
    await page.getByLabel('Establecer como rutina activa').uncheck();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('upload-preview.png'), fullPage: true });
    await page.getByRole('button', { name: 'Asignar rutina a @miembro', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Rutina asignada a @miembro' })).toBeVisible();
    expect(api.uploads).toHaveLength(1);
    expect(api.uploads[0].id).toBe('member-id');
    expect(api.uploads[0].makeActive).toBe(false);
    expect(api.uploads[0].routine.name).toBe('Rutina personalizada de miembro');
    expect(api.uploads[0].routine.days[0].sections[0].exercises).toHaveLength(9);
    await expect(page.getByRole('article')).toContainText('2 rutinas guardadas');
    await expect(page.getByRole('article')).toContainText('Rutina activa: Rutina actual');
    await expect(page.getByRole('button', { name: 'Volver a mi plan' })).toBeAttached();
  });
}

test('Excel download reimports and failed assignment/export offer recovery', async ({ page }, testInfo) => {
  const api = await mockApi(page);
  await openTransfer(page);
  const excelDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar Excel', exact: true }).click();
  const download = await excelDownload;
  const excelPath = testInfo.outputPath('downloaded.xlsx');
  await download.saveAs(excelPath);
  const bytes = readFileSync(excelPath);
  const downloaded = parseRoutineWorkbook(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'downloaded.xlsx');
  expect(downloaded).toEqual(original);
  api.badExport(true);
  await page.getByRole('button', { name: 'Descargar JSON', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('version');
  api.badExport(false);
  const jsonDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar JSON', exact: true }).click();
  const json = await jsonDownload;
  const jsonPath = testInfo.outputPath('downloaded.json');
  await json.saveAs(jsonPath);
  expect(validateRoutineFile(JSON.parse(readFileSync(jsonPath, 'utf8')))).toEqual(original);
  await page.getByLabel('Archivo de rutina para miembro').setInputFiles(excelPath);
  await expect(page.getByLabel('Nombre de la rutina a asignar')).toHaveValue('Rutina actual');
  api.failAssignment(true);
  await page.getByRole('button', { name: 'Asignar rutina a @miembro', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('No se pudo guardar');
  await expect(page.getByLabel('Nombre de la rutina a asignar')).toHaveValue('Rutina actual');
  api.failAssignment(false);
  await page.getByRole('button', { name: 'Asignar rutina a @miembro', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Rutina asignada a @miembro' })).toBeVisible();
  expect(api.uploads[0].sourceFile).toBe('downloaded.xlsx');
  expect(api.uploads[0].makeActive).toBe(true);
  expect(api.uploads[0].routine.days).toEqual(original.days);
});

test('the new Excel template can be uploaded and malformed JSON leaves navigation usable', async ({ page }, testInfo) => {
  await mockApi(page);
  await openTransfer(page);
  const templateDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar plantilla Excel' }).click();
  const download = await templateDownload;
  const templatePath = testInfo.outputPath('template.xlsx');
  await download.saveAs(templatePath);
  const input = page.getByLabel('Archivo de rutina para miembro');
  await input.setInputFiles(templatePath);
  await expect(page.getByLabel('Nombre de la rutina a asignar')).toHaveValue('Rutina personalizada');
  await input.setInputFiles({ name: 'ai.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(routineWorkbookBytes(variable)) });
  await expect(page.getByText('Día 1 · Tren superior · 9 ejercicios', { exact: true })).toBeVisible();
  await input.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('```json\n{}\n```') });
  await expect(page.getByRole('alert')).toContainText('sin Markdown');
  await expect(page.getByRole('button', { name: 'Volver a mi plan' })).toBeAttached();
});
