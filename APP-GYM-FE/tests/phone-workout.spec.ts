import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const template = JSON.parse(readFileSync(new URL('../../APP-GYM-BE/data/default-plan.json', import.meta.url), 'utf8'));
const nutrition = JSON.parse(readFileSync(new URL('./fixtures/nutrition.json', import.meta.url), 'utf8'));
const user = { id: 'phone-test', fullName: 'Ana Rodríguez Apellido Largo', username: 'ana', role: 'user' };
const candidate = { id: 'bench-new', name: 'Press banca con mancuernas', normalizedName: 'press banca con mancuernas', category: 'main',
  techniqueExplanation: '', techniqueSteps: [], recommendations: [], material: ['Mancuernas'], estimatedMinutes: 5,
  status: 'active', aliases: [], muscleFocus: [], muscles: ['chest'], videos: [], supportsWeight: true, weightUnit: 'kg' };

function workspace() {
  const plan = structuredClone(template);
  const source = plan.days.find((d: any) => !d.isRest);
  plan.id = 'phone-plan';
  plan.name = 'Plan de entrenamiento con un nombre largo para pantalla pequeña';
  plan.days = [1, 2, 3].map(n => ({ ...structuredClone(source), id: `day-${n}`, day: n, week: 1,
    sections: source.sections.map((section: any) => ({ ...section, exercises: section.id === 'main'
      ? section.exercises.slice(0, 2).map((e: any, i: number) => ({ ...e, id: `exercise-${n}-${i}`, catalogId: i === 0 ? 'bench-old' : `other-${i}`,
        name: i === 0 ? 'Press banca horizontal' : e.name, sets: 2, videos: [], restSeconds: 90, weightUnit: 'kg' })) : [] })) }));
  return { version: 1, plans: [plan], activePlanId: plan.id, progress: {} };
}
async function mock(page: Page, options: { admin?: boolean; failed?: boolean; malformed?: boolean; expired?: boolean; delay?: number; recorded?: boolean } = {}) {
  let data: any = workspace();
  if (options.recorded) data.progress['phone-plan'] = { 'day-2': { exercises: [], sets: { 'exercise-2-0': [
    { setNumber: 1, weight: 40, weightUnit: 'kg', actualReps: 8, rir: 2, secondsPerRep: 3, completedAt: '2026-12-08T10:00:00Z' },
  ] } } };
  const writes: any[] = [];
  const control = { failed: options.failed || false, expired: options.expired || false, malformed: options.malformed || false,
    loginUserId: user.id, get data() { return data; }, writes };
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/auth/session') return route.fulfill({ json: { setupRequired: false, user: { ...user, role: options.admin ? 'admin' : 'user' } } });
    if (path === '/auth/logout') return route.fulfill({ status: 204 });
    if (path === '/auth/login') {
      if (control.loginUserId === user.id) control.expired = false;
      return route.fulfill({ json: { user: { ...user, id: control.loginUserId } } });
    }
    if (path === '/exercises') return route.fulfill({ json: [candidate] });
    if (path === '/nutrition/metadata') return route.fulfill({ json: nutrition.metadata });
    if (path === '/nutrition') return route.fulfill({ json: nutrition.ready });
    if (path === '/app-data') {
      if (route.request().method() === 'PUT') {
        writes.push(route.request().postDataJSON());
        if (options.delay) await new Promise(resolve => setTimeout(resolve, options.delay));
        if (control.failed || control.expired) return route.fulfill({ status: control.expired ? 401 : 503, json: { error: control.expired ? 'La sesión ha caducado. Inicia sesión para guardar.' : 'Conexión interrumpida.' } });
        data = route.request().postDataJSON();
      }
      return route.fulfill({ json: control.malformed ? { version: 999 } : data });
    }
    return route.fulfill({ status: 404, json: { error: 'No disponible en esta prueba.' } });
  });
  return control;
}
const playerUrl = '/plan/exercise/exercise-1-0?day=1';
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  for (const dialog of await page.getByRole('dialog').all()) {
    expect(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  }
}

for (const width of [320, 390, 1440]) {
  test(`phone workout entry, kg conversion and completion recovery at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const control = await mock(page, { delay: 250 });
    await page.goto(playerUrl);
    const exercise = page.getByRole('dialog', { name: 'Press banca horizontal' });
    await expect(exercise).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: `test-results/player-layout-${width}.png` });
    await expect(exercise.getByRole('combobox', { name: /Unidad del peso/ })).toHaveCount(1);
    await exercise.getByLabel('Unidad del peso de la serie 1', { exact: true }).selectOption('lb');
    await exercise.getByLabel('Repeticiones reales de la serie 1', { exact: true }).fill('10');
    await exercise.getByLabel('Peso de la serie 1', { exact: true }).fill('100');
    await exercise.getByLabel('RIR de la serie 1', { exact: true }).fill('2');
    if (width < 700) {
      expect(await exercise.getByLabel('Peso de la serie 1', { exact: true }).evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
      const box = await exercise.getByRole('button', { name: 'Completar serie 1', exact: true }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    const fields = await exercise.locator('.ep-performance-row').first().locator('input').all();
    const rects = await Promise.all(fields.map(field => field.boundingBox()));
    expect(new Set(rects.map(rect => Math.round(rect!.y))).size).toBe(1);
    expect(await exercise.getByLabel('RIR de la serie 1', { exact: true }).evaluate(input => getComputedStyle(input).appearance)).toBe('textfield');
    await expect(exercise.locator('.ep-performance-head')).toBeVisible();
    await exercise.getByLabel('Peso de la serie 1', { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/phone-entry-${width}.png` });
    await exercise.getByRole('button', { name: 'Completar serie 1', exact: true }).click();
    await expect(exercise.getByText('Guardado', { exact: true })).toBeVisible();
    const saved = control.data.progress['phone-plan']['day-1'].sets['exercise-1-0'][0];
    expect(saved.weightUnit).toBe('kg'); expect(saved.weight).toBe(45.36);
    await expect(exercise.getByLabel('Peso de la serie 2', { exact: true })).toHaveValue('100');
    await expect(exercise.locator('.ep-weight-unit')).toHaveText(['lb', 'lb']);
    const writeCount = control.writes.length;
    await exercise.getByLabel('Unidad del peso de la serie 1', { exact: true }).selectOption('kg');
    await expect(exercise.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('45.36');
    await expect(exercise.getByLabel('Peso de la serie 2', { exact: true })).toHaveValue('45.36');
    expect(control.writes.length).toBe(writeCount);
    await exercise.getByRole('button', { name: 'Cerrar ejercicio', exact: true }).click();
    await page.getByRole('button', { name: 'Finalizar sesión', exact: true }).click();
    const finish = page.getByRole('dialog');
    await expect(finish.getByRole('region', { name: 'Resumen de la sesión' })).toBeVisible();
    await finish.getByRole('button', { name: 'Salir', exact: true }).click();
    expect(control.data.progress['phone-plan']['day-1'].completedAt).toBeUndefined();
    await page.getByRole('button', { name: 'Finalizar sesión', exact: true }).click();
    await page.getByRole('button', { name: 'Finalizar con ejercicios pendientes', exact: true }).click();
    await expect(page.getByText('Guardado', { exact: true })).toBeVisible();
    expect(control.data.progress['phone-plan']['day-1'].completedAt).toBeTruthy();
    expect(control.data.progress['phone-plan']['day-1'].exercises).toEqual([]);
    expect(control.data.progress['phone-plan']['day-1'].sets['exercise-1-0'].filter((s: any) => s.completedAt)).toHaveLength(1);
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('pulso:workout-draft:')).length)).toBe(0);
    if (width === 390) {
      await page.getByRole('button', { name: 'Editar estado', exact: true }).click();
      await page.getByRole('button', { name: 'Volver a dejar pendiente', exact: true }).click();
      await expect(page.getByText('Guardado', { exact: true })).toBeVisible();
      expect(control.data.progress['phone-plan']['day-1'].sets).toBeUndefined();
      expect(control.data.exerciseHistory).toHaveLength(1);
      await page.getByRole('button', { name: 'Empezar rutina', exact: true }).click();
      await expect(page.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('45.36');
      await expect(page.getByRole('button', { name: 'Completar serie 1', exact: true })).toBeEnabled();
    }
  });
  test(`five mobile destinations and admin menu at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock(page, { admin: true });
    await page.goto('/plan');
    await expect(page.getByRole('heading', { name: 'Mi plan.' })).toBeVisible();
    if (width <= 700) {
      const nav = page.getByRole('navigation', { name: 'Navegación móvil' });
      await expect(nav.locator(':scope > button')).toHaveCount(5);
      await nav.getByRole('button', { name: 'Progreso', exact: true }).click();
      await page.getByRole('button', { name: 'Progreso de pesos', exact: true }).click();
      await expect(page).toHaveURL(/strength-progress/);
      await nav.getByRole('button', { name: 'Más', exact: true }).click();
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Usuarios', exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    } else await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: `test-results/phone-plan-${width}.png`, fullPage: true });
    const nav = page.getByRole('navigation', { name: width < 700 ? 'Navegación móvil' : 'Navegación principal' });
    await nav.getByRole('button', { name: 'Nutrición', exact: true }).click();
    await expect(page.locator('.nutrition-page')).toBeVisible();
    if (width < 700) {
      await expect(nav.locator(':scope > button')).toHaveCount(5);
      await nav.getByRole('button', { name: 'Más', exact: true }).click();
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Usuarios', exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await nav.getByRole('button', { name: 'Plan', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Mi plan.' })).toBeVisible();
    }
    await noOverflow(page);
  });
}

test('failed saves retain inputs, retry latest snapshot, session expiry stays recoverable', async ({ page }) => {
  const control = await mock(page, { failed: true });
  await page.goto(playerUrl);
  const exercise = page.getByRole('dialog');
  await exercise.getByLabel('Peso de la serie 1', { exact: true }).fill('30');
  await exercise.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await expect(exercise.getByText('Cambios sin guardar', { exact: true })).toBeVisible();
  await expect(exercise.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('30');
  await exercise.getByLabel('Peso de la serie 1', { exact: true }).fill('35');
  await exercise.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  expect(control.writes).toHaveLength(1);
  control.failed = false;
  await exercise.getByRole('button', { name: 'Reintentar guardado', exact: true }).click();
  await expect(exercise.getByText('Guardado', { exact: true })).toBeVisible();
  expect(control.data.progress['phone-plan']['day-1'].sets['exercise-1-0'][0].weight).toBe(35);
  control.expired = true;
  await exercise.getByLabel('Peso de la serie 1', { exact: true }).fill('36');
  await exercise.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await expect(exercise.getByText('Cambios sin guardar', { exact: true })).toBeVisible();
  await expect(exercise.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('36');
  await page.getByRole('button', { name: 'Restablecer sesión', exact: true }).click();
  const login = page.getByRole('dialog', { name: 'Restablecer sesión', exact: true });
  control.loginUserId = 'different-account';
  await login.getByLabel('Usuario', { exact: true }).fill('test');
  await login.getByLabel('Contraseña', { exact: true }).fill('test-only');
  await login.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await expect(login.getByRole('alert')).toContainText('cuenta original');
  const countBefore = control.writes.length;
  expect(control.expired).toBe(true);
  control.loginUserId = user.id;
  await login.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await expect(login).not.toBeVisible();
  await expect(exercise.getByText('Guardado', { exact: true })).toBeVisible();
  expect(control.writes.length).toBe(countBefore + 1);
  expect(control.data.progress['phone-plan']['day-1'].sets['exercise-1-0'][0].weight).toBe(36);
});

for (const width of [320, 390, 1440]) {
  test(`modal header and actions stay reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 700 ? 560 : 900 });
    await mock(page);
    await page.goto(playerUrl);
    await page.getByRole('button', { name: 'Cambiar ejercicio', exact: true }).click();
    const swap = page.getByRole('dialog', { name: 'Cambiar ejercicio' });
    await swap.getByRole('button', { name: /Press banca con mancuernas/ }).click();
    await swap.getByRole('radio', { name: 'Todo el plan', exact: true }).check();
    await swap.getByText('Ver días afectados y conservados', { exact: true }).click();
    await swap.locator('.modal-body').evaluate(element => { element.scrollTop = element.scrollHeight; });
    const header = await swap.locator('.modal-heading').boundingBox();
    const body = await swap.locator('.modal-body').boundingBox();
    const confirm = await swap.getByRole('button', { name: /Confirmar cambio/ }).boundingBox();
    expect(header!.y).toBeGreaterThanOrEqual(0);
    expect(body!.height).toBeGreaterThan(80);
    expect(confirm!.y + confirm!.height).toBeLessThanOrEqual(width < 700 ? 560 : 900);
    await expect(swap.getByRole('button', { name: 'Cerrar', exact: true })).toBeInViewport();
    await expect(swap.getByRole('button', { name: /Confirmar cambio/ })).toBeInViewport();
    await noOverflow(page);
    await page.screenshot({ path: `test-results/modal-layout-${width}.png` });
    await page.keyboard.press('Escape');
    await expect(swap).not.toBeVisible();
    await expect(page.getByRole('button', { name: 'Cambiar ejercicio', exact: true })).toBeFocused();
    await page.getByRole('dialog', { name: 'Press banca horizontal' }).getByRole('button', { name: 'Reordenar', exact: true }).click();
    const reorder = page.getByRole('dialog', { name: /Reordenar/ });
    await expect(reorder).toBeVisible();
    await expect(reorder.getByRole('button', { name: 'Cerrar ventana de reordenar' })).toBeInViewport();
    await noOverflow(page);
    await page.screenshot({ path: `test-results/reorder-layout-${width}.png` });
    await page.keyboard.press('Escape');
    await expect(reorder).not.toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Press banca horizontal' }).getByRole('button', { name: 'Reordenar', exact: true })).toBeFocused();
  });
}

test('refresh offers explicit draft restore without completing pending sets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page);
  await page.goto(playerUrl);
  await page.getByLabel('Unidad del peso de la serie 1', { exact: true }).selectOption('lb');
  await page.getByLabel('Peso de la serie 1', { exact: true }).fill('42.5');
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('pulso:workout-draft:')).length)).toBe(1);
  page.on('dialog', dialog => dialog.accept());
  await page.reload();
  await expect(page.getByRole('region', { name: 'Recuperar entrenamiento' })).toBeVisible();
  await page.getByRole('button', { name: 'Recuperar entradas', exact: true }).click();
  await expect(page.getByLabel('Unidad del peso de la serie 1', { exact: true })).toHaveValue('lb');
  await expect(page.getByLabel('Peso de la serie 1', { exact: true })).toHaveValue('42.5');
  await expect(page.getByRole('button', { name: 'Completar serie 1', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Saltar ejercicio', exact: true }).click();
  await expect(page).toHaveURL(/exercise-1-1/);
  await expect(page.getByLabel('Unidad del peso de la serie 1', { exact: true })).toHaveValue('kg');
  await expect(page.getByRole('combobox', { name: /Unidad del peso/ })).toHaveCount(1);
});

for (const scope of ['Solo este día', 'Todo el plan']) {
  test(`quick swap previews ${scope}, skips recorded results, restores focus`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    const control = await mock(page, { recorded: true });
    await page.goto(playerUrl);
    await page.getByRole('button', { name: 'Cambiar ejercicio', exact: true }).click();
    const swap = page.getByRole('dialog', { name: 'Cambiar ejercicio' });
    await expect(swap).toBeVisible();
    await swap.getByRole('button', { name: /Press banca con mancuernas/ }).click();
    await swap.getByRole('radio', { name: scope, exact: true }).check();
    await expect(swap).toContainText(scope === 'Todo el plan' ? '2 apariciones cambiarán; 1 se conservan' : '1 apariciones cambiarán; 0 se conservan');
    await noOverflow(page);
    await page.screenshot({ path: `test-results/swap-${scope === 'Todo el plan' ? 'plan' : 'day'}.png`, fullPage: true });
    await swap.getByRole('button', { name: /Confirmar cambio/ }).click();
    await expect(page.getByRole('dialog', { name: 'Press banca con mancuernas' })).toBeVisible();
    await expect(page.getByRole('dialog').getByText('Guardado', { exact: true })).toBeVisible();
    expect(control.data.plans[0].days[1].sections.find((s: any) => s.id === 'main').exercises[0].catalogId).toBe('bench-old');
    expect(control.data.plans[0].days[2].sections.find((s: any) => s.id === 'main').exercises[0].catalogId).toBe(scope === 'Todo el plan' ? 'bench-new' : 'bench-old');
  });
}

test('malformed workspace keeps navigation and retry usable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const control = await mock(page, { malformed: true });
  await page.goto('/plan');
  await expect(page.getByRole('alert')).toContainText('no son válidos');
  await expect(page.getByRole('navigation', { name: 'Navegación móvil' })).toBeVisible();
  control.malformed = false;
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mi plan.' })).toBeVisible();
});

test('expired rest draft restores timestamps without auto-advancing or finishing', async ({ page }) => {
  const control = await mock(page);
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Empezar rutina', exact: true }).click();
  const exercise = page.getByRole('dialog', { name: 'Press banca horizontal' });
  await exercise.getByRole('button', { name: 'Completar serie 1', exact: true }).click();
  await expect(exercise.getByText('Guardado', { exact: true })).toBeVisible();
  await exercise.getByRole('button', { name: 'Saltar', exact: true }).click();
  await exercise.getByRole('button', { name: 'Completar serie 2', exact: true }).click();
  await expect(exercise.getByText('Guardado', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find(k => k.startsWith('pulso:workout-draft:'))!;
    const draft = JSON.parse(sessionStorage.getItem(key)!);
    draft.restEndsAt = Date.now() - 2000; draft.restRemaining = 90; draft.savedAt = Date.now();
    sessionStorage.setItem(key, JSON.stringify(draft));
  });
  page.on('dialog', d => d.accept());
  await page.reload();
  await page.getByRole('button', { name: 'Recuperar entradas', exact: true }).click();
  await expect(exercise).toBeVisible();
  await expect(exercise.getByRole('button', { name: 'Completar serie 2', exact: true })).toBeDisabled();
  await expect.poll(() => page.getByRole('dialog').count()).toBe(1);
  expect(control.data.progress['phone-plan']['day-1'].completedAt).toBeUndefined();
});

test('recorded occurrences cannot be replaced and escape closes only top dialog', async ({ page }) => {
  await mock(page);
  await page.goto(playerUrl);
  await page.getByRole('button', { name: 'Completar serie 1', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('Guardado', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cambiar ejercicio', exact: true }).click();
  const swap = page.getByRole('dialog', { name: 'Cambiar ejercicio' });
  await expect(swap).toContainText('ya tiene resultados registrados');
  await page.keyboard.press('Tab');
  expect(await swap.locator(':focus').count()).toBe(1);
  await page.keyboard.press('Escape');
  await expect(swap).not.toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Press banca horizontal' })).toBeVisible();
});

test('short phone viewport keeps focused numeric input reachable above keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await mock(page);
  await page.goto(playerUrl);
  const input = page.getByLabel('Peso de la serie 1', { exact: true });
  await input.fill('25');
  await expect.poll(async () => {
    const field = await input.boundingBox();
    const header = await page.locator('.ep-header').boundingBox();
    return !!field && !!header && field.y >= header.y + header.height && field.y + field.height <= 500;
  }).toBe(true);
  await noOverflow(page);
  await page.screenshot({ path: 'test-results/phone-keyboard-390.png' });
});

test('render failure retains shared navigation and retry remounts content', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await mock(page);
  await page.route('**/src/pages/ProfilePage.tsx*', route => route.fulfill({ contentType: 'application/javascript',
    body: `export function ProfilePage() { if (!sessionStorage.getItem('test-render-recovery')) throw new Error('Render failure fixture'); return 'Perfil recuperado'; }` }));
  await page.goto('/profile');
  await expect(page.getByRole('alert')).toContainText('No pudimos mostrar esta pantalla');
  await expect(page.getByRole('navigation', { name: 'Navegación móvil' })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('test-render-recovery', 'true'));
  await page.getByRole('button', { name: 'Reintentar pantalla', exact: true }).click();
  await expect(page.locator('#main-content')).toContainText('Perfil recuperado');
});
