import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normaliseExerciseName } from '../src/utils/exercise-normalizer.js';

const directory = fileURLToPath(new URL('..', import.meta.url));
const outputPath = resolve(directory, '..', 'EXERCISES-WITH-VIDEO.md');
const muscleLabels = {
  chest: 'Pecho', back: 'Espalda', shoulders: 'Hombros', biceps: 'Bíceps', triceps: 'Tríceps',
  forearms: 'Antebrazos', 'rotator-cuff': 'Manguito rotador', quads: 'Cuádriceps', hamstrings: 'Isquiotibiales',
  glutes: 'Glúteos', adductors: 'Aductores', abductors: 'Abductores', calves: 'Gemelos', tibialis: 'Tibial',
  'hip-flexors': 'Flexores de cadera', abs: 'Abdomen',
};

function mergeExercises(exercises) {
  const merged = new Map();
  for (const exercise of exercises) {
    const videos = Array.isArray(exercise.videos) ? exercise.videos.filter((video) => /^https?:\/\//.test(video.url || '')) : [];
    if (!videos.length) continue;
    const key = exercise.id || normaliseExerciseName(exercise.name);
    const current = merged.get(key) || { name: exercise.name, muscles: new Set(), material: new Set(), videos: new Map() };
    for (const muscle of exercise.muscles || []) current.muscles.add(typeof muscle === 'string' ? muscle : muscle.name || muscle.code);
    for (const item of exercise.material || []) current.material.add(item);
    for (const video of videos) current.videos.set(video.url, video);
    merged.set(key, current);
  }
  return [...merged.values()].map((exercise) => ({
    name: exercise.name,
    muscles: [...exercise.muscles].filter(Boolean),
    material: [...exercise.material].filter(Boolean),
    videos: [...exercise.videos.values()],
  })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

async function fromSnapshot() {
  const data = JSON.parse(await readFile(resolve(directory, 'data', 'app-data.json'), 'utf8'));
  return mergeExercises((data.plans || []).flatMap((plan) => (plan.days || []).flatMap((day) =>
    (day.sections || []).flatMap((section) => section.exercises || []))));
}

async function loadCatalog() {
  try {
    const { postgresEnabled } = await import('../src/config/database.js');
    if (!postgresEnabled) throw Object.assign(new Error('Conexión PostgreSQL no configurada.'), { code: 'DB_NOT_CONFIGURED' });
    const { listCatalogExercises } = await import('../src/services/catalog.service.js');
    return { exercises: mergeExercises(await listCatalogExercises({ status: 'active' })), source: 'PostgreSQL mediante conexión/túnel configurado', warning: null };
  } catch (error) {
    return {
      exercises: await fromSnapshot(),
      source: '`APP-GYM-BE/data/app-data.json` (snapshot local)',
      warning: `PostgreSQL no disponible al exportar: ${error?.code || error?.message || 'error desconocido'}.`,
    };
  }
}

function safe(value) {
  return String(value || '—').replaceAll('|', '\\|').replaceAll('\n', ' ');
}

const { exercises, source, warning } = await loadCatalog();
const totalVideos = exercises.reduce((total, exercise) => total + exercise.videos.length, 0);
const driveVideos = exercises.reduce((total, exercise) => total + exercise.videos.filter((video) => /drive\.google\.com/i.test(video.url)).length, 0);
const generatedAt = new Date().toISOString();
const rows = exercises.map((exercise, index) => {
  const landscape = exercise.videos.filter((video) => video.orientation === 'landscape').length;
  const portrait = exercise.videos.filter((video) => video.orientation === 'portrait').length;
  const representative = exercise.videos.find((video) => /drive\.google\.com/i.test(video.url)) || exercise.videos[0];
  const formats = [landscape ? `${landscape} horizontal` : '', portrait ? `${portrait} vertical` : ''].filter(Boolean).join(' · ') || 'Sin orientación';
  const muscles = exercise.muscles.map((muscle) => muscleLabels[muscle] || muscle);
  return `| ${index + 1} | ${safe(exercise.name)} | ${safe(muscles.join(', '))} | ${safe(exercise.material.join(', '))} | ${exercise.videos.length} | ${formats} | [Abrir](${representative.url}) |`;
});

const markdown = `# Ejercicios con video

Generado: ${generatedAt}

Fuente: ${source}

${warning ? `> **Aviso:** ${warning} Inventario puede diferir del catálogo vivo hasta restablecer túnel y volver a ejecutar exportación.\n` : ''}
## Resumen

- Ejercicios con video: **${exercises.length}**
- Videos únicos: **${totalVideos}**
- Videos de Google Drive: **${driveVideos}**
- Otros videos: **${totalVideos - driveVideos}**

## Inventario

| # | Ejercicio | Músculos | Material | Videos | Formatos | Video de referencia |
|---:|---|---|---|---:|---|---|
${rows.join('\n')}

## Actualización

Con túnel PostgreSQL activo:

\`\`\`powershell
cd APP-GYM-BE
node --env-file-if-exists=.env scripts/export-video-catalog.js
\`\`\`
`;

await writeFile(outputPath, markdown, 'utf8');
console.log(JSON.stringify({ outputPath, source, exercises: exercises.length, videos: totalVideos, driveVideos, warning }, null, 2));
