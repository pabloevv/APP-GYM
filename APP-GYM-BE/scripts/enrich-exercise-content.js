import { readFile } from 'node:fs/promises';
import pg from 'pg';

// Additive catalog enrichment. Dry-run by default; --apply writes atomically.
// Existing videos and technique are never removed or overwritten.
const apply = process.argv.includes('--apply');
const technique = JSON.parse(await readFile(new URL('../data/technique-enrichment.json', import.meta.url), 'utf8'));
const media = JSON.parse(await readFile(new URL('../data/video-enrichment.json', import.meta.url), 'utf8'));
const client = new pg.Client({ connectionTimeoutMillis: 10_000 });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout = '5s'");
  const targetNames = [...new Set([...technique.exercises, ...media.exercises].map((item) => item.name))];
  const { rows } = await client.query('SELECT id, canonical_name, status FROM exercises ORDER BY id');
  await client.query('SELECT id FROM exercises WHERE canonical_name = ANY($1::text[]) ORDER BY id FOR UPDATE', [targetNames]);
  const byName = new Map(rows.map((row) => [row.canonical_name, row]));
  const report = { applied: apply, techniques: [], videos: [], archived: [], missingNames: [] };
  for (const item of technique.exercises) {
    const exercise = byName.get(item.name);
    if (!exercise) { report.missingNames.push(item.name); continue; }
    if (!Array.isArray(item.steps) || item.steps.length < 3 || item.steps.some((step) => typeof step !== 'string' || !step.trim())) {
      throw new Error(`Invalid technique: ${item.name}`);
    }
    const existing = await client.query('SELECT 1 FROM exercise_technique_steps WHERE exercise_id=$1 LIMIT 1', [exercise.id]);
    if (existing.rowCount) continue;
    for (const [index, step] of item.steps.entries()) {
      await client.query('INSERT INTO exercise_technique_steps (exercise_id,position,instruction) VALUES ($1,$2,$3)', [exercise.id,index + 1,step]);
    }
    report.techniques.push(item.name);
  }
  for (const item of media.exercises) {
    const exercise = byName.get(item.name);
    if (!exercise) { report.missingNames.push(item.name); continue; }
    for (const video of item.videos) {
      const url = new URL(video.url);
      if (video.source === 'youtube') {
        if (url.hostname !== 'www.youtube.com' || !/^[\w-]{11}$/.test(url.searchParams.get('v') || '') ||
            !video.reviewed || !(video.durationSeconds > 0 && video.durationSeconds <= 90) ||
            !(video.width > 0 && video.height > 0) ||
            video.orientation !== (video.height > video.width ? 'portrait' : 'landscape')) {
          throw new Error(`Unverified video: ${item.name} ${video.url}`);
        }
      } else if (video.source !== 'drive' || !video.existingExerciseName) {
        throw new Error(`Unsupported video source: ${item.name}`);
      }
      // Do not add a second clip of the same orientation to an already covered exercise.
      const existing = await client.query('SELECT 1 FROM exercise_videos WHERE exercise_id=$1 AND is_active AND orientation=$2 LIMIT 1', [exercise.id,video.orientation]);
      if (existing.rowCount) continue;
      if (video.source === 'drive') {
        const source = byName.get(video.existingExerciseName);
        const verified = await client.query('SELECT 1 FROM exercise_videos WHERE exercise_id=$1 AND url=$2 AND orientation=$3 AND is_active', [source?.id,video.url,video.orientation]);
        if (!verified.rowCount) throw new Error(`Missing source video: ${item.name}`);
      }
      await client.query('INSERT INTO exercise_videos (exercise_id,label,orientation,source,url) VALUES ($1,$2,$3,$4,$5)',
        [exercise.id,video.label,video.orientation,video.source,video.url]);
      report.videos.push({ name:item.name, url:video.url, orientation:video.orientation });
    }
  }
  // Explicit user-requested removal from the active catalog; history keeps its IDs.
  for (const name of ['Abductores', 'Adductores', 'Curl bíceps agarre']) {
    const result = await client.query("UPDATE exercises SET status='archived', updated_at=now() WHERE canonical_name=$1 AND status='active' RETURNING id", [name]);
    if (result.rowCount) report.archived.push(name);
  }
  if (report.missingNames.length) throw new Error(`Unknown canonical names: ${report.missingNames.join(', ')}`);
  await client.query(apply ? 'COMMIT' : 'ROLLBACK');
  console.log(JSON.stringify(report,null,2));
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
