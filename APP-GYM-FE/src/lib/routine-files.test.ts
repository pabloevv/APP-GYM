import { describe, expect, it } from 'vitest';
import { read, utils, write } from 'xlsx';
import { TEMPLATE_HEADERS, TEMPLATE_SUBHEADERS } from './excel';
import { buildRoutinePrompt, planToRoutineFile, ROUTINE_FILE_EXAMPLE, routineFileToPlan, validateRoutineFile } from '../../../shared/routine-transfer';
import { parseRoutineWorkbook, routineWorkbook, routineWorkbookBytes } from './routine-files';

describe('routine transfer files', () => {
  it('round trips different day counts, sections, sets, reps, units and zero values through Excel', () => {
    const file = validateRoutineFile(structuredClone(ROUTINE_FILE_EXAMPLE));
    const exercise = file.days[0].sections[0].exercises[0];
    Object.assign(exercise, { sets: 8, reps: '12/10/8/6', targetWeight: 0, weightUnit: 'lb', restSeconds: 0,
      notes: 'Ajustar en la siguiente sesión', material: ['Mancuernas'], muscles: ['chest'], supportsWeight: true });
    file.days[2].sections[0].exercises[0].sets = null;
    const parsed = parseRoutineWorkbook(routineWorkbookBytes(file), 'rutina.xlsx');
    expect(parsed).toEqual(file);
    expect(parsed.days.map((day) => day.sections.reduce((sum, section) => sum + section.exercises.length, 0))).toEqual([2, 0, 2]);
    expect(read(routineWorkbookBytes(file), { type: 'array' }).SheetNames).toEqual(['Rutina', 'Dias', 'Ejercicios']);
  });

  it('uses fresh identities and manual sections so imports never copy user progress or add exercises', () => {
    let id = 0;
    const makeId = () => `new-${++id}`;
    const first = routineFileToPlan(ROUTINE_FILE_EXAMPLE, makeId, 'rutina.json');
    const second = routineFileToPlan(ROUTINE_FILE_EXAMPLE, makeId, 'rutina.json');
    expect(first.id).not.toBe(second.id);
    expect(first.days[0].id).not.toBe(second.days[0].id);
    expect(first.days[0].sections.every((section) => section.generation?.mode === 'manual')).toBe(true);
    expect(planToRoutineFile(first)).toEqual(validateRoutineFile(ROUTINE_FILE_EXAMPLE));
  });

  it('supports more than seven exercises with individual prescriptions', () => {
    const file = structuredClone(ROUTINE_FILE_EXAMPLE);
    file.days[0].sections[0].exercises = Array.from({ length: 12 }, (_, index) => ({ name: `Ejercicio ${index + 1}`, sets: index, reps: `${index + 1}-${index + 3}` }));
    const parsed = parseRoutineWorkbook(routineWorkbookBytes(file), 'variable.xlsx');
    expect(parsed.days[0].sections[0].exercises.map((exercise) => [exercise.sets, exercise.reps])).toEqual(file.days[0].sections[0].exercises.map((exercise) => [exercise.sets, exercise.reps]));
  });

  it('accepts a legacy workbook even when its training sheet is named Rutina', () => {
    const book = utils.book_new();
    utils.book_append_sheet(book, utils.aoa_to_sheet([TEMPLATE_HEADERS, TEMPLATE_SUBHEADERS,
      [1, 'Fase A', 'Fuerza', 'Flexiones', 3, '12'], [2, 'Fase A', 'Descanso'],
    ]), 'Rutina');
    const file = parseRoutineWorkbook(write(book, { type: 'array', bookType: 'xlsx' }), 'anterior.xlsx');
    expect(file.days).toHaveLength(2);
    expect(file.days[0].sections[0].exercises[0]).toMatchObject({ name: 'Flexiones', sets: 3, reps: '12' });
    expect(file.days[1].isRest).toBe(true);
  });

  it('rejects invalid day numbers, section names, prescriptions, rest exercises and unexpected fields', () => {
    const invalid = [
      (file: Record<string, any>) => { file.days[1].day = 3; },
      (file: Record<string, any>) => { file.days[0].sections[0].id = 'invalid'; },
      (file: Record<string, any>) => { file.days[0].sections[0].exercises[0].sets = 1.5; },
      (file: Record<string, any>) => { file.days[0].sections[0].exercises[0].estimatedMinutes = 1.5; },
      (file: Record<string, any>) => { file.days[0].type = 'x'.repeat(181); },
      (file: Record<string, any>) => { file.days[0].sections[0].exercises[0].reps = ''; },
      (file: Record<string, any>) => { file.days[0].isRest = true; },
      (file: Record<string, any>) => { file.days[0].sections.push(file.days[0].sections[0]); },
      (file: Record<string, any>) => { file.ownerId = 'another-user'; },
    ];
    for (const change of invalid) {
      const file = structuredClone(ROUTINE_FILE_EXAMPLE);
      change(file);
      expect(() => validateRoutineFile(file)).toThrow();
    }
  });

  it('rejects formulas, unknown days, repeated exercise orders and corrupt workbook headers', () => {
    for (const change of [
      (book: ReturnType<typeof routineWorkbook>) => { book.Sheets.Ejercicios.D2 = { t: 's', f: '"Squat"', v: 'Squat' }; },
      (book: ReturnType<typeof routineWorkbook>) => { book.Sheets.Ejercicios.A2.v = 99; },
      (book: ReturnType<typeof routineWorkbook>) => { book.Sheets.Ejercicios.C3.v = 1; },
      (book: ReturnType<typeof routineWorkbook>) => { book.Sheets.Dias.A1.v = 'Day number'; },
    ]) {
      const book = routineWorkbook(ROUTINE_FILE_EXAMPLE);
      change(book);
      expect(() => parseRoutineWorkbook(write(book, { type: 'array', bookType: 'xlsx' }), 'invalid.xlsx')).toThrow();
    }
  });

  it('AI prompt describes the exact contract and has a valid example', () => {
    const prompt = buildRoutinePrompt('miembro');
    expect(prompt).toContain('@miembro');
    expect(prompt).toContain('cantidad libre y diferente en cada día');
    expect(validateRoutineFile(JSON.parse(prompt.slice(prompt.indexOf('{\n')))).days).toHaveLength(3);
  });
});
