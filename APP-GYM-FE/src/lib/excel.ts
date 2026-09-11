import { read, utils, type WorkSheet } from "xlsx";
import type {
  Exercise,
  MuscleGroup,
  Plan,
  PlanSummary,
  WorkoutDay,
  WorkoutSection,
} from "../types";

export const TEMPLATE_HEADERS = [
  "Día",
  "Fase",
  "Tipo de Entrenamiento",
  ...Array.from({ length: 7 }, (_, index) => [
    `Ejercicio ${index + 1}`,
    "",
    "",
  ]).flat(),
];

export const TEMPLATE_SUBHEADERS = [
  "",
  "",
  "",
  ...Array.from({ length: 7 }, () => [
    "Ejercicio",
    "Series",
    "Repeticiones",
  ]).flat(),
];

export const ESTIMATION_NOTE =
  "Las series y repeticiones proceden del Excel. La duración mantiene una estimación orientativa de 5 minutos por ejercicio; el archivo no especifica pausas, vídeos ni duración. El material y los músculos se orientan por el nombre del ejercicio.";
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_PLAN_DAYS = 3660;
const HEADER_ROWS = 2;
const EXERCISE_START_COLUMN = 3;
const COLUMNS_PER_EXERCISE = 3;
const normalize = (value: unknown) =>
  String(value ?? "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const valueAt = (sheet: WorkSheet, row: number, col: number): unknown =>
  sheet[utils.encode_cell({ r: row, c: col })]?.v ?? "";
const isEmpty = (value: unknown) =>
  value == null || String(value).trim() === "";
const isExercisePlaceholder = (value: unknown) =>
  isEmpty(value) || String(value).trim() === "-";

function inferMaterial(name: string): string[] {
  const n = normalize(name);
  const material = new Set<string>();
  if (/mancuerna|\bmanc\b/.test(n)) material.add("Mancuernas");
  if (/barra|remo t/.test(n)) material.add("Barra");
  if (/polea|gironda/.test(n)) material.add("Poleas");
  if (
    /maquina|\bmaq\b|prensa|pec deck|multipower|hack squat|dominadas asistidas|extension de cuadriceps|curl.*isquios/.test(
      n,
    )
  )
    material.add("Máquinas");
  if (/banca|banco|scott|inclinado|pecho apoyado/.test(n))
    material.add("Banco");
  if (/fitball/.test(n)) material.add("Fitball");
  if (/suelo|plancha|puente de gluteo/.test(n)) material.add("Esterilla");
  return [...material];
}

function inferMuscles(name: string): MuscleGroup[] {
  const n = normalize(name);
  if (/curl.*isquios/.test(n)) return ["hamstrings"];
  if (/gemelo|soleo/.test(n)) return ["calves"];
  if (/abductor|abduccion/.test(n)) return ["abductors"];
  if (/aductor|aduccion/.test(n)) return ["adductors"];
  if (/triceps|press frances|fondos|dips/.test(n)) return ["triceps"];
  if (/biceps/.test(n)) return ["biceps"];
  if (/hip thrust|puente.*gluteo|puente|multicadera/.test(n)) return ["glutes"];
  if (/peso muerto/.test(n)) return ["hamstrings", "glutes", "back"];
  if (/leg press|press (?:de )?pierna|sentadilla|zancada|step up|hack squat|prensa/.test(n))
    return ["quads", "glutes"];
  if (/cuadriceps/.test(n)) return ["quads"];
  if (/press militar|elevacion(?:es)? lat|pajaros|deltoides|face pull/.test(n))
    return ["shoulders"];
  if (/remo|jalon|dominadas|pull over|pullover/.test(n)) return ["back", "biceps"];
  if (/press|pec deck|flexiones/.test(n)) return ["chest", "triceps"];
  if (/plancha/.test(n)) return ["abs"];
  return [];
}

function makeExercise(
  name: string,
  sets: number | null,
  reps: string,
  day: number,
  slot: number,
): Exercise {
  return {
    id: `day-${day}-exercise-${slot}`,
    name,
    sets,
    reps,
    restSeconds: null,
    estimatedMinutes: 5,
    durationIsEstimated: true,
    material: inferMaterial(name),
    materialIsInferred: true,
    muscles: inferMuscles(name),
    notes: null,
    videos: [],
  };
}

function makeSections(exercises: Exercise[]): WorkoutSection[] {
  return [
    {
      id: "warmup",
      title: "Calentamiento",
      exercises: [],
      estimatedMinutes: 0,
      durationIsEstimated: false,
    },
    {
      id: "main",
      title: "Principal",
      exercises,
      estimatedMinutes: exercises.length * 5,
      durationIsEstimated: exercises.length > 0,
    },
    {
      id: "cooldown",
      title: "Vuelta a la calma",
      exercises: [],
      estimatedMinutes: 0,
      durationIsEstimated: false,
    },
  ];
}

function safeText(value: unknown, label: string, row: number): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error(`Fila ${row}: ${label} debe contener texto.`);
  if (value.length > 500)
    throw new Error(
      `Fila ${row}: ${label} supera los 500 caracteres permitidos.`,
    );
  return value.trim();
}

function safeSets(value: unknown, exercise: number, row: number): number | null {
  if (isEmpty(value)) return null;
  const sets = Number(value);
  if (
    (typeof value !== "number" && !/^\d+$/.test(String(value).trim())) ||
    !Number.isSafeInteger(sets) ||
    sets < 0
  ) {
    throw new Error(
      `Fila ${row}: Series del Ejercicio ${exercise} debe ser un número entero no negativo, o quedar vacío si no se especifica.`,
    );
  }
  return sets;
}

function safeReps(value: unknown, exercise: number, row: number): string {
  if (isEmpty(value))
    throw new Error(
      `Fila ${row}: Repeticiones del Ejercicio ${exercise} no puede estar vacío.`,
    );
  const reps = String(value).trim();
  if (reps.length > 100)
    throw new Error(
      `Fila ${row}: Repeticiones del Ejercicio ${exercise} supera los 100 caracteres permitidos.`,
    );
  return reps;
}

function validateSheetBounds(sheet: WorkSheet): number {
  if (!sheet["!ref"]) throw new Error("La hoja de entrenamiento está vacía.");
  const bounds = utils.decode_range(sheet["!ref"]);
  if (bounds.e.r > MAX_PLAN_DAYS + 100)
    throw new Error(
      `El plan es demasiado largo. Se admiten hasta ${MAX_PLAN_DAYS} días.`,
    );
  return bounds.e.r;
}

function exerciseColumnCount(sheet: WorkSheet): number {
  // Ignore formatting-only columns, but never silently discard populated cells.
  let lastColumn = EXERCISE_START_COLUMN - 1;
  for (const [address, cell] of Object.entries(sheet)) {
    if (address.startsWith("!") || (!cell.f && cell.t !== "e" && isEmpty(cell.v))) continue;
    lastColumn = Math.max(lastColumn, utils.decode_cell(address).c);
  }
  const exerciseColumns = lastColumn + 1 - EXERCISE_START_COLUMN;
  if (exerciseColumns % COLUMNS_PER_EXERCISE !== 0) {
    throw new Error("Hay datos fuera de la plantilla. Cada bloque debe incluir Ejercicio, Series y Repeticiones.");
  }
  const count = exerciseColumns / COLUMNS_PER_EXERCISE;
  for (let index = 0; index < count; index += 1) {
    const column = EXERCISE_START_COLUMN + index * COLUMNS_PER_EXERCISE;
    if (
      normalize(valueAt(sheet, 0, column)) !== `ejercicio ${index + 1}` ||
      normalize(valueAt(sheet, 1, column)) !== "ejercicio" ||
      normalize(valueAt(sheet, 1, column + 1)) !== "series" ||
      normalize(valueAt(sheet, 1, column + 2)) !== "repeticiones"
    ) {
      throw new Error(`Revisa los encabezados de la nueva plantilla en el bloque ${index + 1}: Ejercicio ${index + 1}, Ejercicio, Series y Repeticiones.`);
    }
  }
  return count;
}

function validateCells(sheet: WorkSheet) {
  for (const [address, cell] of Object.entries(sheet)) {
    if (address.startsWith("!")) continue;
    if (cell.t === "e")
      throw new Error(`La celda ${address} contiene un error de Excel. Corrígelo antes de importar.`);
    if (cell.f && cell.v == null)
      throw new Error(`La celda ${address} contiene una fórmula sin resultado. Guarda el archivo en Excel antes de importarlo.`);
  }
}

function extractSummary(
  sheet: WorkSheet | undefined,
): (string | number | null)[][] {
  if (!sheet?.["!ref"]) return [];
  const bounds = utils.decode_range(sheet["!ref"]);
  if (bounds.e.r > 100 || bounds.e.c > 10)
    throw new Error(
      "La hoja Resumen es demasiado grande para la plantilla. Revisa el archivo.",
    );
  return utils
    .sheet_to_json<
      (string | number | null)[]
    >(sheet, { header: 1, defval: null, raw: true })
    .map((row) =>
      row.map((value) =>
        typeof value === "string" || typeof value === "number" ? value : null,
      ),
    );
}

/** Reads all exercise blocks in the workbook locally. No data is uploaded. */
export function parseWorkoutWorkbook(
  buffer: ArrayBuffer,
  name = "Rutina importada.xlsx",
): Plan {
  if (buffer.byteLength > MAX_FILE_BYTES)
    throw new Error(
      "El archivo supera los 5 MB permitidos. Usa una copia que contenga únicamente el plan y el resumen.",
    );
  if (buffer.byteLength < 4)
    throw new Error("El archivo está vacío o no es un Excel válido.");
  const signature = new Uint8Array(buffer, 0, 4);
  if (
    signature[0] !== 0x50 ||
    signature[1] !== 0x4b ||
    signature[2] !== 0x03 ||
    signature[3] !== 0x04
  ) {
    throw new Error(
      "Selecciona un archivo .xlsx válido con la plantilla de entrenamiento.",
    );
  }

  let workbook: ReturnType<typeof read>;
  try {
    workbook = read(buffer, {
      type: "array",
      cellFormula: true,
      cellDates: false,
      sheetRows: MAX_PLAN_DAYS + 102,
    });
  } catch {
    throw new Error(
      "No se pudo abrir el Excel. Comprueba que sea un archivo .xlsx válido y que no tenga contraseña.",
    );
  }
  const matchingSheets = workbook.SheetNames.filter((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const baseHeadersMatch = TEMPLATE_HEADERS.slice(0, 3).every(
      (header, col) => normalize(valueAt(sheet, 0, col)) === normalize(header),
    );
    return baseHeadersMatch;
  });
  if (matchingSheets.length === 0) {
    throw new Error(
      "La hoja debe usar los encabezados de la nueva plantilla: Día, Fase, Tipo de Entrenamiento y bloques de Ejercicio, Series y Repeticiones.",
    );
  }
  if (matchingSheets.length > 1)
    throw new Error(
      "Hay varias hojas de entrenamiento. Deja un solo plan por archivo para evitar importar la rutina equivocada.",
    );

  const sheetName = matchingSheets[0];
  const sheet = workbook.Sheets[sheetName];
  // !fullref retains the original range if sheetRows limited the parsed sheet.
  if (
    sheet["!fullref"] &&
    utils.decode_range(sheet["!fullref"]).e.r > MAX_PLAN_DAYS + 100
  ) {
    throw new Error(
      `El plan es demasiado largo. Se admiten hasta ${MAX_PLAN_DAYS} días.`,
    );
  }
  const lastRow = validateSheetBounds(sheet);
  validateCells(sheet);
  const exerciseCount = exerciseColumnCount(sheet);
  const columnCount = EXERCISE_START_COLUMN + exerciseCount * COLUMNS_PER_EXERCISE;
  const days: WorkoutDay[] = [];
  const seen = new Set<number>();
  for (let row = HEADER_ROWS; row <= lastRow; row += 1) {
    const values = Array.from({ length: columnCount }, (_, column) =>
      valueAt(sheet, row, column),
    );
    if (values.every(isEmpty)) continue;
    const dayValue = values[0];
    const day = Number(dayValue);
    if (
      isEmpty(dayValue) ||
      (typeof dayValue !== "number" &&
        !/^\d+$/.test(String(dayValue).trim())) ||
      !Number.isSafeInteger(day) ||
      day < 1 ||
      day > MAX_PLAN_DAYS
    ) {
      throw new Error(
        `Fila ${row + 1}: Día debe ser un número entero entre 1 y ${MAX_PLAN_DAYS}.`,
      );
    }
    if (seen.has(day))
      throw new Error(
        `El día ${day} está repetido. Cada día debe aparecer una sola vez.`,
      );
    seen.add(day);
    const phase = safeText(values[1], "Fase", row + 1);
    const type = safeText(values[2], "Tipo de Entrenamiento", row + 1);
    const isRest = normalize(type) === "descanso";
    const exercises: Exercise[] = [];
    for (let index = 0; index < exerciseCount; index += 1) {
      const column = EXERCISE_START_COLUMN + index * COLUMNS_PER_EXERCISE;
      const exerciseName = values[column];
      const setsValue = values[column + 1];
      const repsValue = values[column + 2];
      if (isExercisePlaceholder(exerciseName)) {
        if (!isEmpty(setsValue) || !isEmpty(repsValue))
          throw new Error(
            `Fila ${row + 1}: el Ejercicio ${index + 1} está vacío, pero contiene Series o Repeticiones.`,
          );
        continue;
      }
      exercises.push(
        makeExercise(
          safeText(exerciseName, `Ejercicio ${index + 1}`, row + 1),
          safeSets(setsValue, index + 1, row + 1),
          safeReps(repsValue, index + 1, row + 1),
          day,
          index + 1,
        ),
      );
    }
    if (isRest && exercises.length > 0)
      throw new Error(
        `Fila ${row + 1}: el día ${day} está marcado como Descanso, pero contiene ejercicios. Revisa el tipo de entrenamiento.`,
      );
    days.push({
      id: `day-${day}`,
      day,
      week: Math.ceil(day / 7),
      phase,
      type,
      isRest,
      sections: makeSections(exercises),
      estimatedMinutes: exercises.length * 5,
      durationIsEstimated: exercises.length > 0,
      material: [
        ...new Set(exercises.flatMap((exercise) => exercise.material)),
      ],
      materialIsInferred: exercises.length > 0,
      muscles: [...new Set(exercises.flatMap((exercise) => exercise.muscles))],
    });
  }
  if (days.length === 0)
    throw new Error(
      "El archivo no contiene días. Añade al menos un día de entrenamiento a la plantilla.",
    );
  days.sort((a, b) => a.day - b.day);
  for (let index = 0; index < days.length; index += 1) {
    if (days[index].day !== index + 1)
      throw new Error(
        `Falta el día ${index + 1}. Los días deben ser consecutivos y empezar en 1.`,
      );
  }
  if (days.every((day) => day.isRest))
    throw new Error(
      "La rutina solo contiene descansos. Añade al menos un día de entrenamiento.",
    );

  const summarySheetName = workbook.SheetNames.find(
    (candidate) => normalize(candidate) === "resumen",
  );
  const summaryRows = extractSummary(
    summarySheetName ? workbook.Sheets[summarySheetName] : undefined,
  );
  const warnings = [
    "El Excel no incluye calentamiento ni vuelta a la calma. Estas secciones quedan pendientes.",
    "El Excel no incluye vídeos, descansos entre series ni duración por ejercicio.",
  ];
  if (!summarySheetName)
    warnings.push(
      "El archivo no incluye la hoja Resumen; el resumen se calcula a partir de los días.",
    );
  const trainingDays = days.filter((day) => !day.isRest).length;
  const expectedSummary: Record<string, number> = {
    "duracion del plan": days.length,
    entrenamientos: trainingDays,
    descansos: days.length - trainingDays,
  };
  if (
    summaryRows.some(
      (row) =>
        expectedSummary[normalize(row[0])] !== undefined &&
        Number(row[1]) !== expectedSummary[normalize(row[0])],
    )
  ) {
    warnings.push(
      "La hoja Resumen no coincide con los días del plan. Se muestran los totales calculados de los días importados.",
    );
  }
  const sourceFile = name.split(/[\\/]/).pop() || "Rutina importada.xlsx";
  return {
    id: `plan-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
    name:
      sourceFile
        .replace(/\.xlsx$/i, "")
        .replace(/[_-]+/g, " ")
        .trim() || "Rutina importada",
    description: `${days.length} días de entrenamiento y recuperación, organizados en ${new Set(days.map((day) => day.phase)).size} fases.`,
    category: "muscle",
    sourceFile,
    importedAt: new Date().toISOString(),
    days,
    metadata: {
      sheetName,
      summaryRows,
      warnings,
      estimationNote: ESTIMATION_NOTE,
    },
  };
}

export function summarizePlan(plan: Plan): PlanSummary {
  const exercises = plan.days.flatMap((day) =>
    day.sections.flatMap((section) => section.exercises),
  );
  return {
    totalDays: plan.days.length,
    trainingDays: plan.days.filter((day) => !day.isRest).length,
    restDays: plan.days.filter((day) => day.isRest).length,
    weeks: Math.ceil(Math.max(0, ...plan.days.map((day) => day.day)) / 7),
    phases: [...new Set(plan.days.map((day) => day.phase))],
    exerciseCount: exercises.length,
    uniqueExercises: new Set(
      exercises.map((exercise) => normalize(exercise.name)),
    ).size,
  };
}
