import test from 'node:test';
import assert from 'node:assert/strict';
import { generateRoutine, validateTrainingPreferences } from './src/services/routine-generator.service.js';
import { EQUIPMENT, EQUIPMENT_LABELS, TRAINING_LIBRARY } from './src/utils/training-library.js';
import { completeWorkoutSections } from './src/utils/exercise-sections.js';
import { inferMuscleAssignment } from './src/utils/muscle-inference.js';

const profile = { birthDate: '1995-01-01', heightCm: 180, weightKg: 80, trainingDaysPerWeek: 3,
  experienceLevel: 'intermediate', fitnessGoal: 'muscle', availableEquipment: EQUIPMENT, athleticGoal: 'none', sportDays: [], reduceBodyFat: false };
const catalog = TRAINING_LIBRARY.map((template, index) => ({
  id: `catalog-${index}`,
  name: template.catalogNames[0],
  status: 'active',
  aliases: [],
  videos: [{ id: `video-${index}`, url: `https://videos.test/${index}` }],
  material: template.equipment.map((key) => EQUIPMENT_LABELS[key]),
  muscles: template.muscles,
  techniqueSteps: template.techniqueSteps,
}));
const generate = (overrides = {}, options = {}) => generateRoutine({ profile: { ...profile, ...overrides }, catalog, now: new Date('2026-09-16T00:00:00Z'), ...options });
const main = (plan) => plan.days.flatMap((day) => day.sections[1].exercises);

test('all weekly availabilities produce exact counts and recovery days across weeks', () => {
  for (let count = 1; count <= 7; count++) {
    const plan = generate({ trainingDaysPerWeek: count });
    for (let week = 1; week <= 4; week++) assert.equal(plan.days.filter((day) => day.week === week && !day.isRest).length, count);
    assert.equal(new Set(plan.days.map((day) => day.id)).size, 28);
    assert.ok(plan.days.filter((day) => day.isRest).every((day) => day.sections.every((section) => !section.exercises.length)));
    if (count > 4) assert.equal(plan.days.filter((day) => day.week === 1 && day.type === 'Actividad suave').length, count - 4);
  }
});

test('three-day plans alternate targeted upper and lower sessions instead of repeating full body', () => {
  const plan = generate({ trainingDaysPerWeek: 3 });
  const types = (week) => plan.days.filter((day) => day.week === week && !day.isRest).map((day) => day.type);
  assert.deepEqual(types(1), ['Tren superior · Empuje', 'Tren inferior', 'Tren superior · Tracción']);
  assert.deepEqual(types(2), ['Tren inferior', 'Tren superior', 'Tren inferior']);
  assert.ok(types(1).every((type) => !type.includes('cuerpo completo')));
  assert.equal(plan.metadata.generation.split, 'upper-lower');
});

test('repeated upper days split push and pull without sharing strength exercises', () => {
  for (let count = 3; count <= 7; count++) {
    const plan = generate({ trainingDaysPerWeek: count }, { weeks: 12 });
    for (let week = 1; week <= 12; week++) {
      const upperDays = plan.days.filter((day) => day.week === week && day.type.startsWith('Tren superior'));
      const patterns = (day) => day.sections[1].exercises.map((exercise) => exercise.prescription.pattern);
      if (upperDays.length === 1) {
        assert.equal(upperDays[0].type, 'Tren superior');
        assert.deepEqual(patterns(upperDays[0]), ['push', 'pull', 'vertical-pull', 'shoulder', 'biceps', 'triceps']);
        continue;
      }
      assert.equal(upperDays.length, 2);
      const [push, pull] = upperDays;
      assert.deepEqual(patterns(push), ['push', 'shoulder', 'triceps']);
      assert.deepEqual(patterns(pull), ['pull', 'vertical-pull', 'biceps']);
      assert.ok(['chest', 'shoulders', 'triceps'].every((code) => push.muscles.includes(code)));
      assert.ok(['back', 'biceps'].every((code) => pull.muscles.includes(code)));
      const pushIds = new Set(push.sections[1].exercises.map((exercise) => exercise.catalogId));
      assert.ok(pull.sections[1].exercises.every((exercise) => !pushIds.has(exercise.catalogId)));
    }
  }
});

test('full-body sessions keep push and pull; limited pull equipment does not duplicate an exercise', () => {
  for (const count of [1, 2]) {
    const plan = generate({ trainingDaysPerWeek: count });
    for (const day of plan.days.filter((day) => !day.isRest)) {
      assert.equal(day.type, 'Fuerza de cuerpo completo');
      assert.ok(day.sections[1].exercises.some((exercise) => exercise.prescription.pattern === 'push'));
      assert.ok(day.sections[1].exercises.some((exercise) => exercise.prescription.pattern === 'pull'));
    }
  }
  for (const equipment of [['lat-pulldown'], ['bands'], ['dumbbells']]) {
    const plan = generate({ trainingDaysPerWeek: 4, availableEquipment: equipment });
    const pull = plan.days.find((day) => day.type === 'Tren superior · Tracción');
    assert.ok(pull.sections[1].exercises.some((exercise) => ['pull', 'vertical-pull'].includes(exercise.prescription.pattern)));
    const ids = pull.sections[1].exercises.map((exercise) => exercise.catalogId);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test('volleyball adds power before strength, sport conditioning and optional body composition', () => {
  const standard = generate();
  const sport = generate({ athleticGoal: 'volleyball', reduceBodyFat: true });
  assert.ok(!main(standard).some((exercise) => exercise.prescription.pattern === 'power'));
  assert.ok(main(sport).some((exercise) => exercise.prescription.pattern === 'conditioning'));
  assert.ok(main(sport).some((exercise) => exercise.prescription.pattern === 'aerobic'));
  const jumping = sport.days.filter((day) => day.week === 1 && day.sections[1].exercises.some((e) => e.prescription.pattern === 'power'));
  assert.equal(jumping.length, 1);
  assert.ok(jumping.every((day) => day.sections[1].exercises[0].prescription.pattern === 'power'));
  assert.equal(sport.metadata.generation.evidenceReviewedAt, '2026-09-16');
});

test('sport practice and body size restrict jump scheduling without diagnosing body fat', () => {
  const crowded = generate({ athleticGoal: 'volleyball', sportDays: [1, 3, 5, 7] });
  assert.ok(!main(crowded).some((exercise) => exercise.prescription.pattern === 'power'));
  const heavier = generate({ athleticGoal: 'volleyball', weightKg: 120 });
  assert.ok(!main(heavier).some((exercise) => exercise.prescription.pattern === 'power'));
  assert.ok(main(heavier).every((exercise) => exercise.targetWeight === null));
});

test('active and recovering injuries screen all sections; severe injuries and rehab cannot auto-generate', () => {
  for (const status of ['active', 'recovering']) {
    const plan = generate({ athleticGoal: 'volleyball' }, { injuries: [{ muscleCode: 'shoulders', injuryName: 'Hombro', severity: 'mild', status }] });
    assert.ok(plan.days.flatMap((day) => day.sections.flatMap((section) => section.exercises)).every((exercise) => !exercise.muscles.includes('shoulders')));
    assert.ok(!main(plan).some((exercise) => ['power', 'conditioning'].includes(exercise.prescription.pattern)));
  }
  assert.throws(() => generate({}, { injuries: [{ muscleCode: 'quads', severity: 'severe', status: 'active' }] }), /profesional/);
  assert.throws(() => generate({ fitnessGoal: 'rehab' }), /profesional/);
});

test('available machines ranked; home alternatives still provide technique and balanced patterns', () => {
  const gym = generate();
  assert.ok(main(gym).some((exercise) => exercise.name === 'Prensa inclinada discos'));
  const home = generate({ fitnessGoal: 'home', availableEquipment: ['bands'] });
  assert.ok(main(home).every((exercise) => exercise.material.every((item) => item === 'Bandas elásticas')));
  assert.ok(main(home).some((exercise) => exercise.prescription.pattern === 'pull'));
  assert.ok(main(home).every((exercise) => exercise.techniqueSteps.length >= 4));
  assert.throws(() => generate({ availableEquipment: [] }), /tracción/);
  assert.throws(() => validateTrainingPreferences({ availableEquipment: ['unknown'] }), /equipo/);
});

test('generated exercises keep canonical catalog names, ids and videos', () => {
  const plan = generate();
  const catalogById = new Map(catalog.map((exercise) => [exercise.id, exercise]));
  for (const exercise of plan.days.flatMap((day) => day.sections.flatMap((section) => section.exercises))) {
    const canonical = catalogById.get(exercise.catalogId);
    assert.ok(canonical);
    assert.equal(exercise.name, canonical.name);
    assert.deepEqual(exercise.videos, canonical.videos);
  }
  assert.throws(() => generate({}, { catalog: [] }), /catálogo/);
});

test('missing, blank and invalid video URLs cannot make an exercise eligible or shadow valid aliases', () => {
  const invalidVideos = [undefined, null, [], {}, [null], [{}], [{ url: null }], [{ url: 42 }],
    [{ url: '' }], [{ url: '   ' }], [{ url: 'not-a-url' }], [{ url: '/video.mp4' }],
    [{ url: 'javascript:alert(1)' }], [{ url: 'ftp://videos.test/demo.mp4' }]];
  const legPress = catalog.find((exercise) => exercise.name === 'Prensa inclinada discos');
  for (const videos of invalidVideos) {
    const unavailable = { ...legPress, id: 'without-video', videos };
    const plan = generate({}, { catalog: [...catalog, unavailable] });
    assert.ok(main(plan).some((exercise) => exercise.catalogId === legPress.id));
    assert.ok(!main(plan).some((exercise) => exercise.catalogId === unavailable.id));
    assert.throws(() => generate({}, { catalog: catalog.map((exercise) => ({ ...exercise, videos })) }), /catálogo/);
  }
});

test('selection falls back to a video-backed variant and returns only usable catalog videos', () => {
  const legPress = catalog.find((exercise) => exercise.name === 'Prensa inclinada discos');
  const validVideo = { id: 'http-video', url: 'http://videos.test/alternative' };
  const mixedCatalog = catalog.map((exercise) => exercise.id === legPress.id
    ? { ...exercise, videos: [{ url: '' }] }
    : { ...exercise, videos: [...exercise.videos, { url: '' }, null, { url: 'invalid' }] });
  mixedCatalog.push({ ...legPress, id: 'alternative', name: 'PRENSA PIERNA POLEA', videos: [validVideo, { url: null }] });
  mixedCatalog.push({ ...legPress, id: 'archived', status: 'archived', videos: legPress.videos });
  const plan = generate({}, { catalog: mixedCatalog });
  assert.deepEqual(main(plan).find((exercise) => exercise.prescription.pattern === 'squat').videos, [validVideo]);
  for (const exercise of plan.days.flatMap((day) => day.sections.flatMap((section) => section.exercises))) {
    assert.notEqual(exercise.catalogId, legPress.id);
    assert.notEqual(exercise.catalogId, 'archived');
    assert.ok(exercise.videos.length > 0);
    assert.ok(exercise.videos.every((video) => ['http:', 'https:'].includes(new URL(video.url).protocol)));
  }
});

test('biceps selection uses the video-backed DB name instead of the generic placeholder', () => {
  const template = TRAINING_LIBRARY.find((exercise) => exercise.key === 'hammer-curl');
  const canonical = { id: 'db-hammer-curl', name: 'CURL DE BÍCEPS MARTILLO MANCUERNAS', status: 'active', aliases: [],
    muscles: template.muscles, videos: [{ url: 'https://drive.google.com/file/d/hammer-curl/preview' }] };
  const dbCatalog = [...catalog.filter((exercise) => !template.catalogNames.includes(exercise.name)),
    { ...canonical, id: 'generic-placeholder', name: 'Curl de bíceps martillo', videos: [] }, canonical];
  const pull = generate({ trainingDaysPerWeek: 4 }, { catalog: dbCatalog }).days.find((day) => day.type === 'Tren superior · Tracción');
  const biceps = pull.sections[1].exercises.find((exercise) => exercise.prescription.pattern === 'biceps');
  assert.equal(biceps.catalogId, canonical.id);
  assert.equal(biceps.name, canonical.name);
});

test('catalog selection prefers a Google Drive-backed exercise variant', () => {
  const mixedCatalog = catalog.map((exercise) => ({ ...exercise, videos: exercise.videos.map((video) => ({ ...video })) }));
  const legPress = mixedCatalog.find((exercise) => exercise.name === 'Prensa inclinada discos');
  legPress.videos = [{ id: 'non-drive', url: 'https://videos.test/leg-press' }];
  mixedCatalog.push({
    ...legPress,
    id: 'drive-leg-press',
    name: 'PRENSA PIERNA POLEA',
    videos: [{ id: 'drive-video', url: 'https://drive.google.com/file/d/example/preview' }],
  });
  const plan = generate({}, { catalog: mixedCatalog });
  const squat = main(plan).find((exercise) => exercise.prescription.pattern === 'squat');
  assert.equal(squat.catalogId, 'drive-leg-press');
  assert.equal(plan.metadata.generation.videoPolicy, 'prefer-google-drive');
});

test('progression reduces fourth-week sets; generated anatomy and preparation survive normalization', () => {
  const plan = generate();
  const first = plan.days[0].sections[1].exercises[0];
  const fourth = plan.days[21].sections[1].exercises[0];
  assert.ok(fourth.sets < first.sets);
  assert.ok(inferMuscleAssignment(first).muscles.length > 0);
  const firstDayMainMuscles = [...new Set(plan.days[0].sections.find((section) => section.id === 'main').exercises.flatMap((exercise) => exercise.muscles))];
  assert.deepEqual(plan.days[0].muscles, firstDayMainMuscles);
  const prepared = completeWorkoutSections({ plans: [plan], progress: {} }, []);
  for (const [index, day] of plan.days.entries()) assert.deepEqual(prepared.plans[0].days[index].sections, day.sections);
});

test('invalid anthropometry, age, fractional days and unbounded requests reject', () => {
  for (const change of [{ weightKg: null }, { heightCm: NaN }, { trainingDaysPerWeek: 2.5 }, { birthDate: '2015-01-01' }, { birthDate: null }]) {
    assert.throws(() => generate(change));
  }
  for (const weeks of [0, 1.5, 100, '4']) assert.throws(() => generate({}, { weeks }));
});
