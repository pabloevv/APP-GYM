import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Explicit opt-in. Credentials remain in the local root .env and never enter browser bundles or reports.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test('authenticated read-only review using local credentials', async ({ page }) => {
  test.setTimeout(60000);
  test.skip(!process.env.GYM_AUTH_REVIEW_TARGET, 'Requires an explicitly selected API target.');
  const target = new URL(process.env.GYM_AUTH_REVIEW_TARGET!).origin;
  const ui = process.env.GYM_AUTH_REVIEW_UI ? new URL(process.env.GYM_AUTH_REVIEW_UI).origin : '';
  const source = readFileSync(new URL('../../.env', import.meta.url), 'utf8');
  const value = (key: string) => {
    const raw = source.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm'))?.[1]?.trim() || '';
    return raw.replace(/^(['"])(.*)\1$/, '$2');
  };
  const username = value('USER'), password = value('PASSWORD');
  if (!username || !password) throw new Error('Local login credentials are missing.');
  let authenticated = false;
  let workspaceRead = false;
  let stage = 'login form';
  let loginStatus = 0;
  let workspaceStatus = 0;
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204 });
    if (method !== 'GET' && url.pathname !== '/api/v1/auth/login' && url.pathname !== '/api/v1/auth/logout') {
      return route.fulfill({ status: 403, json: { error: 'La revisión permite únicamente lecturas.' } });
    }
    try {
      const response = await route.fetch({ url: `${target}${url.pathname}${url.search}`, timeout: 12000 });
      if (url.pathname === '/api/v1/auth/login') { authenticated = response.ok(); loginStatus = response.status(); }
      if (url.pathname === '/api/v1/app-data') { workspaceRead = response.ok(); workspaceStatus = response.status(); }
      const headers = { ...response.headers(), 'access-control-allow-origin': ui || 'http://127.0.0.1:5173', 'access-control-allow-credentials': 'true' };
      await route.fulfill({ response, headers });
    } catch {
      await route.fulfill({ status: 503, json: { error: 'No se pudo completar la revisión autenticada.' } });
    }
  });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${ui}/plan`);
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    await page.getByRole('textbox', { name: 'Usuario', exact: true }).fill(username);
    await page.getByLabel('Contraseña', { exact: true }).fill(password);
    stage = 'login request';
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    await expect.poll(() => authenticated).toBe(true);
    stage = 'workspace read';
    await expect.poll(() => workspaceRead, { timeout: 20000 }).toBe(true);
    await expect(page.getByRole('heading', { name: 'Mi plan.', exact: true })).toBeVisible();
    stage = 'routine navigation';
    const nav = page.getByRole('navigation', { name: 'Navegación móvil' });
    await nav.getByRole('button', { name: 'Rutinas', exact: true }).click();
    await expect(page).toHaveURL(/routines/);
    stage = 'progress navigation';
    await nav.getByRole('button', { name: 'Progreso', exact: true }).click();
    await page.getByRole('button', { name: 'Progreso de pesos', exact: true }).click();
    await expect(page).toHaveURL(/strength-progress/);
    await expect(nav).toBeVisible();
    stage = 'nutrition navigation';
    await nav.getByRole('button', { name: 'Nutrición', exact: true }).click();
    await expect(page).toHaveURL(/nutrition/);
    await expect(nav).toBeVisible();
    stage = 'logout';
    await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).last().click();
    await expect(page.getByRole('button', { name: 'Iniciar sesión', exact: true })).toBeVisible();
  } catch {
    // Avoid including authenticated DOM, input values or API bodies in an error report.
    await page.goto('about:blank').catch(() => undefined);
    throw new Error(`Authenticated review failed at ${stage}; login HTTP ${loginStatus}, workspace HTTP ${workspaceStatus}. Credentials and private response bodies suppressed.`);
  }
});
