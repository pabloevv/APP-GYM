import { read, utils, write, type WorkBook, type WorkSheet } from 'xlsx';
import { parseWorkoutWorkbook, TEMPLATE_HEADERS } from './excel';
import { planToRoutineFile, ROUTINE_FILE_LIMIT, ROUTINE_EXERCISE_LIMIT, ROUTINE_DAY_LIMIT, validateRoutineFile, type RoutineFile } from '../../../shared/routine-transfer';

export const DAY_HEADERS = ['Día', 'Semana', 'Fase', 'Tipo', 'Descanso'];
export const EXERCISE_HEADERS = ['Día', 'Sección', 'Orden', 'Ejercicio', 'Series', 'Repeticiones', 'Descanso (s)', 'Minutos', 'Peso', 'Unidad', 'Notas', 'Material', 'Músculos', 'Usa peso'];
const normalize = (value: unknown) => String(value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Editable, one-row-per-exercise format: no fixed number of exercises per day. */
export function routineWorkbook(file: RoutineFile): WorkBook {
  const routine = validateRoutineFile(file);
  const book = utils.book_new();
  const meta = utils.aoa_to_sheet([['Campo', 'Valor'], ['version', 1], ['name', routine.name], ['description', routine.description || ''], ['category', routine.category]]);
  const days = utils.aoa_to_sheet([DAY_HEADERS, ...routine.days.map((day) => [day.day, day.week, day.phase, day.type, day.isRest])]);
  const exercises = utils.aoa_to_sheet([EXERCISE_HEADERS, ...routine.days.flatMap((day) => day.sections.flatMap((section) => section.exercises.map((exercise, index) => [
    day.day, section.id, index + 1, exercise.name, exercise.sets, exercise.reps, exercise.restSeconds, exercise.estimatedMinutes,
    exercise.targetWeight, exercise.weightUnit, exercise.notes, JSON.stringify(exercise.material || []), JSON.stringify(exercise.muscles || []), exercise.supportsWeight,
  ])))]);
  meta['!cols'] = [{ wch: 18 }, { wch: 60 }];
  days['!cols'] = [{ wch: 8 }, { wch: 10 }, { wch: 22 }, { wch: 32 }, { wch: 14 }];
  exercises['!cols'] = EXERCISE_HEADERS.map((_header, index) => ({ wch: [3, 5, 10, 11, 12].includes(index) ? 36 : 16 }));
  for (const [sheet, name] of [[meta, 'Rutina'], [days, 'Dias'], [exercises, 'Ejercicios']] as const) {
    sheet['!autofilter'] = { ref: sheet['!ref']! };
    utils.book_append_sheet(book, sheet, name);
  }
  return book;
}

export function routineWorkbookBytes(file: RoutineFile): ArrayBuffer {
  return write(routineWorkbook(file), { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer;
}

function rows(sheet: WorkSheet | undefined, headers: string[], maxRows: number): unknown[][] {
  if (!sheet?.['!ref']) throw new Error(`Falta una hoja con columnas ${headers.join(', ')}.`);
  const bounds = utils.decode_range(sheet['!fullref'] || sheet['!ref']);
  if (bounds.e.r > maxRows || bounds.e.c >= headers.length) throw new Error('La hoja tiene demasiadas filas o columnas fuera del formato.');
  for (const [address, cell] of Object.entries(sheet)) {
    if (address.startsWith('!')) continue;
    if (cell.f || cell.t === 'e') throw new Error(`La celda ${address} contiene una fórmula o un error. Usa valores de texto o números.`);
  }
  const values = utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, raw: true });
  if (!headers.every((header, index) => normalize(values[0]?.[index]) === normalize(header))) throw new Error(`Encabezados incorrectos. Usa ${headers.join(', ')}.`);
  return values.slice(1).filter((row) => row.some((value) => value != null && value !== ''));
}
function bool(value: unknown, label: string, optional = false): boolean | undefined {
  if (optional && (value == null || value === '')) return undefined;
  if (typeof value === 'boolean') return value;
  if (['true', 'si', '1'].includes(normalize(value))) return true;
  if (['false', 'no', '0'].includes(normalize(value))) return false;
  throw new Error(`${label}: usa TRUE/FALSE o Sí/No.`);
}
const optional = (value: unknown) => value === '' ? null : value;
function list(value: unknown, label: string) {
  if (value == null || value === '') return [];
  try { return JSON.parse(String(value)) as unknown; }
  catch { throw new Error(`${label}: usa una lista JSON de textos, por ejemplo ["Mancuernas"].`); }
}

export function parseRoutineWorkbook(buffer: ArrayBuffer, filename: string): RoutineFile {
  if (buffer.byteLength > ROUTINE_FILE_LIMIT) throw new Error('El archivo supera los 5 MB permitidos.');
  const signature = new Uint8Array(buffer);
  if (signature[0] !== 0x50 || signature[1] !== 0x4b || signature[2] !== 0x03 || signature[3] !== 0x04) throw new Error('Selecciona un archivo .xlsx válido.');
  let book: WorkBook;
  try { book = read(buffer, { type: 'array', cellFormula: true, sheetRows: ROUTINE_EXERCISE_LIMIT + 2 }); }
  catch { throw new Error('No se pudo abrir el Excel. Comprueba el archivo y que no tenga contraseña.'); }
  const find = (name: string) => book.Sheets[book.SheetNames.find((item) => normalize(item) === normalize(name)) || ''];
  // Continue supporting the previous Excel template, including arbitrary block counts.
  const hasLegacyHeaders = book.SheetNames.some((name) => TEMPLATE_HEADERS.slice(0, 3).every((header, column) =>
    normalize(book.Sheets[name][utils.encode_cell({ r: 0, c: column })]?.v) === normalize(header)));
  if (hasLegacyHeaders && find('Dias') && find('Ejercicios')) throw new Error('Hay varias plantillas de entrenamiento en el archivo. Deja una sola rutina.');
  if (hasLegacyHeaders || (!find('Rutina') && !find('Dias') && !find('Ejercicios'))) return planToRoutineFile(parseWorkoutWorkbook(buffer, filename));
  const metaRows = rows(find('Rutina'), ['Campo', 'Valor'], 10);
  const meta: Record<string, unknown> = {};
  for (const [key, value] of metaRows) {
    if (typeof key !== 'string' || Object.hasOwn(meta, key) || !['version', 'name', 'description', 'category'].includes(key)) throw new Error('La hoja Rutina contiene campos repetidos o desconocidos.');
    meta[key] = value;
  }
  const days = rows(find('Dias'), DAY_HEADERS, ROUTINE_DAY_LIMIT).map((row) => ({
    day: row[0], week: optional(row[1]), phase: optional(row[2]), type: row[3], isRest: bool(row[4], `Día ${String(row[0])}.Descanso`),
    sections: [] as { id: unknown; exercises: unknown[] }[],
  }));
  const ordered = new Map<string, Map<number, unknown>>();
  for (const row of rows(find('Ejercicios'), EXERCISE_HEADERS, ROUTINE_EXERCISE_LIMIT)) {
    const day = days.find((item) => item.day === row[0]);
    if (!day) throw new Error(`Ejercicios: el día ${String(row[0])} no existe en la hoja Dias.`);
    const order = row[2];
    if (typeof order !== 'number' || !Number.isSafeInteger(order) || order < 1) throw new Error('Orden debe ser un entero positivo en cada sección.');
    const key = `${String(row[0])}:${String(row[1])}`;
    const entries = ordered.get(key) || new Map<number, unknown>();
    if (entries.has(order)) throw new Error(`Día ${String(row[0])}: el orden ${order} está repetido en ${String(row[1])}.`);
    entries.set(order, { name: row[3], sets: optional(row[4]), reps: row[5] == null ? null : String(row[5]),
      restSeconds: optional(row[6]), estimatedMinutes: optional(row[7]), targetWeight: optional(row[8]), weightUnit: optional(row[9]), notes: optional(row[10]),
      material: list(row[11], 'Material'), muscles: list(row[12], 'Músculos'), supportsWeight: bool(row[13], 'Usa peso', true) });
    ordered.set(key, entries);
    let section = day.sections.find((item) => item.id === row[1]);
    if (!section) { section = { id: row[1], exercises: [] }; day.sections.push(section); }
    section.exercises = [...entries].sort(([a], [b]) => a - b).map(([, exercise]) => exercise);
  }
  return validateRoutineFile({ ...meta, description: meta.description ?? '', days });
}

export async function parseRoutineUpload(file: File): Promise<RoutineFile> {
  if (file.size > ROUTINE_FILE_LIMIT) throw new Error('El archivo supera los 5 MB permitidos.');
  if (/\.xlsx$/i.test(file.name)) return parseRoutineWorkbook(await file.arrayBuffer(), file.name);
  if (!/\.json$/i.test(file.name)) throw new Error('Selecciona un archivo .xlsx o .json.');
  let value: unknown;
  try { value = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); }
  catch { throw new Error('El JSON no es válido. Guarda solo el objeto JSON, sin Markdown ni texto adicional.'); }
  return validateRoutineFile(value);
}

export function downloadRoutineFile(file: RoutineFile, format: 'xlsx' | 'json') {
  const bytes = format === 'xlsx' ? routineWorkbookBytes(file) : JSON.stringify(validateRoutineFile(file), null, 2);
  const blob = new Blob([bytes], { type: format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${file.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 100) || 'rutina'}.${format}`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
