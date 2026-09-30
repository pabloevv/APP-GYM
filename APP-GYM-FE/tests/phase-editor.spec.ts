import { expect, test } from '@playwright/test';

test('phase editor propagates edits and additions, saves phase settings, and supports mobile', async ({ page }, testInfo) => {
  const catalog = ['Sentadilla', 'Prensa', 'Extensión'].map((name, index) => ({
    id: `catalog-${index}`, name, normalizedName: name.toLowerCase(), category: 'main', status: 'active',
    material: ['Máquina'], muscles: ['quads'], muscleFocus: [], videos: [], aliases: [],
    techniqueExplanation: '', techniqueSteps: [], recommendations: [], estimatedMinutes: 5, supportsWeight: true, weightUnit: 'kg',
  }));
  const days = Array.from({ length: 4 }, (_, index) => ({
    id: `day-${index}`, day: index * 7 + 1, week: index + 1, phase: index < 2 ? 'Fase 1' : 'Fase 2',
    type: 'Leg Day 2', isRest: false, muscles: ['quads'], material: ['Máquina'], materialIsInferred: false,
    estimatedMinutes: 5, durationIsEstimated: true,
    sections: [{ id: 'main', title: 'Principal', estimatedMinutes: 5, durationIsEstimated: true, exercises: [{
      ...catalog[0], id: `exercise-${index}`, catalogId: catalog[0].id, sets: index < 2 ? 3 : 4, reps: index < 2 ? '10–12' : '6–8',
      restSeconds: 90, notes: null, durationIsEstimated: true, materialIsInferred: false,
    }] }],
  }));
  let data = { version: 1, activePlanId: 'phase-plan', progress: {}, plans: [{
    id: 'phase-plan', name: 'Rutina por fases', description: '', category: 'muscle', sourceFile: '', importedAt: null,
    metadata: { sheetName: '', summaryRows: [], warnings: [], estimationNote: '' }, days,
  }] };
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    if (path === '/auth/session') return route.fulfill({ json: { setupRequired: false, user: { id: 'user', fullName: 'Test User', username: 'test', role: 'user' } } });
    if (path === '/app-data') {
      if (route.request().method() === 'PUT') data = route.request().postDataJSON();
      return route.fulfill({ json: data });
    }
    if (path === '/exercises') return route.fulfill({ json: catalog });
    if (path === '/user/profile') return route.fulfill({ json: { profile: {}, injuries: [], muscles: [], weightHistory: [] } });
    return route.fulfill({ status: 404 });
  });
  await page.goto('/routines/edit/phase-plan');
  await expect(page.getByRole('heading', { name: 'Tu rutina, por fases' })).toBeVisible();
  await expect(page.locator('.editor-days-list > .panel')).toHaveCount(1);
  await page.getByRole('button', { name: 'Editar Sentadilla', exact: true }).click();
  await page.getByRole('button', { name: 'Selección manual' }).click();
  await page.getByRole('radio', { name: /Prensa/ }).click();
  await page.locator('input[name="sets"]').fill('5');
  await page.getByRole('button', { name: 'Guardar ejercicio', exact: true }).click();
  await expect(page.locator('.plan-editor-exercise').getByText('Prensa', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Añadir ejercicio a Principal del día 1' }).click();
  await expect(page.locator('input[name="sets"]')).toHaveValue('5');
  await page.getByRole('radio', { name: /Extensión/ }).click();
  await page.getByRole('button', { name: 'Guardar ejercicio', exact: true }).click();
  await page.getByRole('button', { name: 'Fase 2 2 sesiones' }).click();
  await expect(page.locator('.plan-editor-exercise').filter({ hasText: 'Prensa' })).toContainText('4 series · 6–8');
  await expect(page.locator('.plan-editor-exercise').filter({ hasText: 'Extensión' })).toContainText('4 series · 6–8');
  await page.locator('input[name="phaseSets"]').fill('2');
  await page.locator('input[name="phaseReps"]').fill('12–15');
  await page.getByRole('button', { name: 'Aplicar a fase' }).click();
  await expect(page.locator('.plan-editor-exercise').filter({ hasText: 'Prensa' })).toContainText('2 series · 12–15');
  await page.screenshot({ path: testInfo.outputPath('phase-editor-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Guardar cambios', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('phase-editor-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await expect.poll(() => data.plans[0].days[0].sections[0].exercises[0].sets).toBe(5);
  expect(data.plans[0].days.map(day => day.sections[0].exercises.length)).toEqual([2, 2, 2, 2]);
  expect(data.plans[0].days[2].sections[0].exercises[0].sets).toBe(2);
  await page.goto('/routines/edit/phase-plan');
  await page.getByRole('button', { name: 'Fase 2 2 sesiones' }).click();
  await expect(page.locator('input[name="phaseSets"]')).toHaveValue('2');
  await page.getByRole('button', { name: 'Días individuales', exact: true }).click();
  await expect(page.locator('.editor-days-list > .panel')).toHaveCount(2);
  await page.locator('.plan-editor-day-details').first().locator('summary').click();
  await page.getByRole('button', { name: 'Editar Prensa', exact: true }).first().click();
  await expect(page.getByLabel('Aplicar cambios a')).toHaveValue('day');
  await page.locator('input[name="sets"]').fill('6');
  await page.getByRole('button', { name: 'Guardar ejercicio', exact: true }).click();
  await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await expect.poll(() => data.plans[0].days[2].sections[0].exercises[0].sets).toBe(6);
  expect(data.plans[0].days[3].sections[0].exercises[0].sets).toBe(2);
  await page.goto('/routines/edit/phase-plan');
  await page.getByText('Organizar semanas en una fase', { exact: true }).click();
  await page.getByLabel('Nombre de fase').fill('Fase 3');
  await page.getByLabel('Desde semana').fill('3');
  await page.getByLabel('Hasta semana').fill('4');
  await page.getByRole('button', { name: 'Agrupar semanas' }).click();
  await expect(page.getByRole('button', { name: 'Fase 3 2 sesiones' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await expect.poll(() => data.plans[0].days[2].phase).toBe('Fase 3');
  expect(data.plans[0].days[3].phase).toBe('Fase 3');
});
