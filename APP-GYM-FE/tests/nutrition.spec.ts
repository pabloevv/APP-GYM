import { readFileSync } from 'node:fs';
import { expect,test,type Page } from '@playwright/test';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/nutrition.json',import.meta.url),'utf8'));
async function api(page:Page,mode='ready') {
  let state=structuredClone(fixture[mode]);const calls:string[]=[];
  await page.route('**/api/v1/**',async route=>{
    const path=new URL(route.request().url()).pathname.replace('/api/v1','');calls.push(path);
    if(route.request().method()==='OPTIONS') return route.fulfill({status:204});
    if(path==='/auth/session') return route.fulfill({json:{setupRequired:false,user:{id:'ana',fullName:'Ana Rodríguez',username:'ana',role:'user'}}});
    if(path==='/nutrition/metadata') return route.fulfill({json:fixture.metadata});
    if(path==='/nutrition') return route.fulfill({json:state});
    if(path==='/nutrition/preview') return route.fulfill({json:fixture.ready.plan});
    if(path==='/nutrition/profile') {state=structuredClone(fixture.ready);state.profile={...route.request().postDataJSON().profile,age:state.bodyProfile.age,heightCm:state.bodyProfile.heightCm,weightKg:state.bodyProfile.weightKg};return route.fulfill({json:state});}
    if(path==='/nutrition/logs') {const input=route.request().postDataJSON();state.logs.push({...input,message:'Comida registrada.'});state.revision++;return route.fulfill({json:state});}
    if(path==='/nutrition/check-ins') {state.checkIns.push({...route.request().postDataJSON().checkIn,proposal:{action:'hold',delta:0,reason:'Primero hacemos el plan más realista.'}});state.revision++;return route.fulfill({json:state});}
    return route.fulfill({status:404,json:{error:'Not found'}});
  });return calls;
}
for(const width of [390,1440]) test(`nutrition dashboard, actual logs, groceries and sources at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:1000});const calls=await api(page);await page.goto('/nutrition');
  await expect(page.getByRole('heading',{name:/Tu comida. Tu vida. Tu ritmo/})).toBeVisible();
  expect(calls).not.toContain('/app-data');expect(calls).not.toContain('/exercises');
  await page.getByLabel('Día del menú').selectOption('0');
  await expect(page.locator('.nut-meal-card')).toHaveCount(3);
  await page.getByRole('button',{name:'Registrar comida',exact:true}).first().click();
  await expect(page.getByRole('status')).toContainText('Comida registrada');
  await page.getByRole('button',{name:'Comí algo distinto'}).first().click();
  const dialog=page.getByRole('dialog',{name:'Registrar mi comida'});await expect(dialog).toBeVisible();
  await dialog.getByLabel('Modo de registro').selectOption('estimate');await dialog.getByLabel('¿Qué comiste?').fill('Casado en restaurante');
  await dialog.getByRole('button',{name:'Guardar comida',exact:true}).click();await expect(dialog).not.toBeVisible();
  await page.getByRole('navigation',{name:'Secciones de nutrición'}).getByRole('button',{name:'Compras'}).click();
  await expect(page.getByRole('heading',{name:'Tu lista, menos vueltas'})).toBeVisible();await expect(page.locator('.nut-grocery-item').first()).toBeVisible();
  await page.getByRole('navigation',{name:'Secciones de nutrición'}).getByRole('button',{name:'Mi semana'}).click();await expect(page.locator('.nut-week-day')).toHaveCount(7);
  await page.getByRole('navigation',{name:'Secciones de nutrición'}).getByRole('button',{name:'Evidencia'}).click();await expect(page.getByRole('link',{name:'Leer fuente primaria'})).toHaveCount(19);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:`test-results/nutrition-${width}.png`,fullPage:true});
});
test('onboarding keeps energy, structure and tracking as independent choices',async({page})=>{
  await api(page,'empty');await page.goto('/nutrition');
  await page.getByLabel('Revisé estas preguntas; las selecciones reflejan mi situación actual.').check();await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await page.getByLabel('Variable del modelo metabólico').selectOption('male');await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await page.getByLabel('¿Qué desayunas y cuáles son tus comidas habituales? Una por línea.').fill('Gallo pinto\nCasado con pollo');await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await page.getByRole('button',{name:/Preciso/}).click();await page.getByLabel('Cuánto deseas registrar').selectOption('none');
  await expect(page.getByLabel('Cambio energético preferido')).toHaveValue('moderate');await page.getByRole('button',{name:'Revisar estrategia'}).click();
  await page.getByRole('button',{name:'Guardar mi estrategia'}).click();await expect(page.getByRole('navigation',{name:'Secciones de nutrición'})).toBeVisible();
});
test('education mode hides calories, old weight prompts and precise menus',async({page})=>{
  await api(page,'unsafe');await page.goto('/nutrition');await expect(page.getByRole('heading',{name:'Primero, tu bienestar'})).toBeVisible();
  await expect(page.locator('.nut-meal-card')).toHaveCount(0);await expect(page.locator('.nut-metrics')).toHaveCount(0);
  await page.getByRole('navigation',{name:'Secciones de nutrición'}).getByRole('button',{name:'Revisión'}).click();
  await expect(page.getByLabel('Peso de la mañana (kg)')).toHaveCount(0);await expect(page.getByLabel('Ingesta media conocida (kcal, opcional)')).toHaveCount(0);
});
test('no calorie tracking shows plate guidance with no kcal figures',async({page})=>{
  await api(page,'simple');await page.goto('/nutrition');await expect(page.getByText('Construye tu plato')).toBeVisible();
  await expect(page.locator('.nut-meal-macros')).toHaveCount(0);await expect(page.locator('.nutrition-page')).not.toContainText('kcal');
});

for(const width of [320,390,1440]) test(`nutrition reuses account measurements without duplicate inputs or payloads at ${width}px`,async({page},testInfo)=>{
  await page.setViewportSize({width,height:900});await api(page,'empty');
  await page.route('**/api/v1/nutrition',route=>route.fulfill({json:{...fixture.empty,bodyProfile:{birthDate:'1984-10-05',age:42,heightCm:188,weightKg:93}}}));
  await page.goto('/nutrition');
  await page.getByLabel('Revisé estas preguntas; las selecciones reflejan mi situación actual.').check();
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  const summary=page.getByRole('region',{name:'Usamos los datos que ya guardaste'});
  await expect(summary).toContainText('42 años');await expect(summary).toContainText('188 cm');await expect(summary).toContainText('93 kg');
  await expect(page.getByLabel('Edad (años)',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Altura (cm)',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Peso actual (kg)',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await summary.screenshot({path:testInfo.outputPath(`shared-profile-${width}.png`)});
  await page.getByLabel('Variable del modelo metabólico').selectOption('male');
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  const previewRequest=page.waitForRequest(request=>request.url().endsWith('/nutrition/preview'));
  await page.getByRole('button',{name:'Revisar estrategia',exact:true}).click();
  const previewBody=(await previewRequest).postDataJSON();
  for(const field of ['age','heightCm','weightKg'])expect(previewBody).not.toHaveProperty(field);
  await expect(page.getByRole('button',{name:'Guardar mi estrategia',exact:true})).toBeVisible();
  const saveRequest=page.waitForRequest(request=>request.url().endsWith('/nutrition/profile')&&request.method()==='PUT');
  await page.getByRole('button',{name:'Guardar mi estrategia',exact:true}).click();
  for(const field of ['age','heightCm','weightKg'])expect((await saveRequest).postDataJSON().profile).not.toHaveProperty(field);
});

test('missing account measurements guide users to their shared profile without fabricated defaults',async({page})=>{
  await page.setViewportSize({width:320,height:900});await api(page,'empty');
  await page.route('**/api/v1/nutrition',route=>route.fulfill({json:{...fixture.empty,bodyProfile:{birthDate:null,age:null,heightCm:null,weightKg:null}}}));
  await page.goto('/nutrition');
  await page.getByLabel('Revisé estas preguntas; las selecciones reflejan mi situación actual.').check();
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  const summary=page.getByRole('region',{name:'Usamos los datos que ya guardaste'});
  await expect(summary.getByText('Sin completar',{exact:true})).toHaveCount(3);
  await expect(page.getByRole('button',{name:'Continuar',exact:true})).toBeDisabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await summary.getByRole('button',{name:'Mi perfil',exact:true}).click();
  await expect(page).toHaveURL(/\/profile$/);
});

for(const width of [320,390,1440]) test(`older API response shows recovery instead of blank nutrition at ${width}px`,async({page},testInfo)=>{
  await page.setViewportSize({width,height:900});await api(page,'empty');
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const legacy=structuredClone(fixture.empty);delete legacy.bodyProfile;
  let recovered=false;
  await page.route('**/api/v1/nutrition',route=>route.fulfill({json:recovered?fixture.empty:legacy}));
  await page.goto('/nutrition');
  const alert=page.getByRole('alert');
  await expect(alert).toContainText('No pudimos cargar tu espacio de nutrición');
  await expect(alert.getByRole('button',{name:'Reintentar conexión'})).toBeVisible();
  await expect(page.getByRole('navigation',{name:width<700?'Navegación móvil':'Navegación principal'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath(`nutrition-recovery-${width}.png`),fullPage:true});
  recovered=true;
  await alert.getByRole('button',{name:'Reintentar conexión'}).click();
  await expect(page.getByRole('heading',{name:'Construyamos tu estrategia'})).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();await expect(page.getByRole('heading',{name:'Construyamos tu estrategia'})).toBeVisible();
  expect(errors).toEqual([]);
});

test('unexpected nutrition render failure preserves navigation and retry remounts content',async({page})=>{
  await page.setViewportSize({width:390,height:900});await api(page);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const broken=structuredClone(fixture.ready);broken.plan.week.days=null;
  let recovered=false;
  await page.route('**/api/v1/nutrition',route=>route.fulfill({json:recovered?fixture.ready:broken}));
  await page.goto('/nutrition');
  const alert=page.getByRole('alert');await expect(alert).toContainText('No pudimos abrir tu espacio de nutrición');
  await expect(page.getByRole('navigation',{name:'Navegación móvil'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  recovered=true;await alert.getByRole('button',{name:'Reintentar conexión'}).click();
  await expect(page.locator('.nut-meal-card')).toHaveCount(3);await expect(page.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});
