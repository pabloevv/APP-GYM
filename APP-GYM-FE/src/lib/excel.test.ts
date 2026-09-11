import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { read, utils, write, type WorkSheet } from "xlsx";
import {
  parseWorkoutWorkbook,
  summarizePlan,
  TEMPLATE_HEADERS,
  TEMPLATE_SUBHEADERS,
} from "./excel";

const realFile = readFileSync(
  new URL(
    "../../Plan_Grefg_84_Dias_Ejercicios_Exactos_Series_y_Repeticiones.xlsx",
    import.meta.url,
  ),
);
const realBuffer = realFile.buffer.slice(
  realFile.byteOffset,
  realFile.byteOffset + realFile.byteLength,
) as ArrayBuffer;

function fixture(
  rows: unknown[][],
  edit?: (sheet: WorkSheet) => void,
  blockCount = 7,
): ArrayBuffer {
  const workbook = utils.book_new();
  const expandedRows = rows.map((row) => [
    ...row.slice(0, 3),
    ...row.slice(3).flatMap((exercise) =>
      Array.isArray(exercise)
        ? exercise
        : exercise == null || exercise === ""
          ? ["", "", ""]
          : [exercise, 3, 12],
    ),
  ]);
  const sheet = utils.aoa_to_sheet([
    [...TEMPLATE_HEADERS.slice(0, 3), ...Array.from({ length: blockCount }, (_, index) => [`Ejercicio ${index + 1}`, "", ""]).flat()],
    [...TEMPLATE_SUBHEADERS.slice(0, 3), ...Array.from({ length: blockCount }, () => ["Ejercicio", "Series", "Repeticiones"]).flat()],
    ...expandedRows,
  ]);
  edit?.(sheet);
  utils.book_append_sheet(workbook, sheet, "Mi rutina");
  return write(workbook, { type: "array", bookType: "xlsx" });
}

describe("importación de la plantilla de entrenamiento", () => {
  it("importa los 84 días reales y conserva cada ejercicio, fase y día de descanso", () => {
    const plan = parseWorkoutWorkbook(
      realBuffer,
      "Plan_Grefg_84_Dias_Ejercicios_Exactos_Series_y_Repeticiones.xlsx",
    );
    expect(summarizePlan(plan)).toEqual({
      totalDays: 84,
      trainingDays: 48,
      restDays: 36,
      weeks: 12,
      phases: ["Fase 1", "Fase 2", "Fase 3"],
      exerciseCount: 325,
      uniqueExercises: 92,
    });
    const workbook = read(realBuffer, { type: "array" });
    const sourceRows = utils
      .sheet_to_json<
        unknown[]
      >(workbook.Sheets["Plan Grefg 84 Días"], { header: 1, defval: "" })
      .slice(2);
    expect(plan.days).toHaveLength(sourceRows.length);
    plan.days.forEach((day, index) => {
      const source = sourceRows[index];
      expect(day.day).toBe(Number(source[0]));
      expect(day.phase).toBe(source[1]);
      expect(day.type).toBe(source[2]);
      expect(
        day.sections[1].exercises.map((exercise) => [
          exercise.name,
          exercise.sets,
          exercise.reps,
        ]),
      ).toEqual(
        Array.from({ length: 7 }, (_, exerciseIndex) => {
          const column = 3 + exerciseIndex * 3;
          return [source[column], source[column + 1], String(source[column + 2])];
        }).filter(([exercise]) => exercise && exercise !== "-"),
      );
      expect(day.isRest).toBe(source[2] === "Descanso");
    });
    expect(plan.metadata.summaryRows).toHaveLength(0);
    expect(plan.metadata.warnings).toHaveLength(3);
  });

  it("conserva series y repeticiones sin inventar vídeos o secciones ausentes", () => {
    const plan = parseWorkoutWorkbook(realBuffer);
    const first = plan.days[0];
    expect(first.sections.map((section) => section.id)).toEqual([
      "warmup",
      "main",
      "cooldown",
    ]);
    expect(first.sections[0].exercises).toEqual([]);
    expect(first.sections[2].exercises).toEqual([]);
    expect(first.estimatedMinutes).toBe(30);
    expect(first.durationIsEstimated).toBe(true);
    expect(first.materialIsInferred).toBe(true);
    expect(first.sections[1].exercises[0]).toMatchObject({
      name: "Press pecho incl. máq",
      sets: 3,
      reps: "12",
      restSeconds: null,
      videos: [],
      notes: null,
    });
    expect(plan.days[1]).toMatchObject({
      isRest: true,
      estimatedMinutes: 0,
      material: [],
      muscles: [],
    });
  });

  it("asigna aductores y prensa de pierna al grupo anatómico correcto", () => {
    const plan = parseWorkoutWorkbook(
      fixture([[1, "Fase 1", "Pierna", "Aductor máquina", "Leg press", "Press de pierna"]]),
    );
    expect(plan.days[0].sections[1].exercises.map((exercise) => exercise.muscles)).toEqual([
      ["adductors"],
      ["quads", "glutes"],
      ["quads", "glutes"],
    ]);
  });

  it("admite otra duración, una hoja renombrada, filas vacías y ordena los días", () => {
    const plan = parseWorkoutWorkbook(
      fixture([
        [2, "Fase A", "Descanso"],
        [],
        [1, "Fase A", "Casa", "Flexiones"],
      ]),
      "Mi_rutina.xlsx",
    );
    expect(plan.name).toBe("Mi rutina");
    expect(plan.days.map((day) => day.day)).toEqual([1, 2]);
    expect(plan.metadata.warnings).toContain(
      "El archivo no incluye la hoja Resumen; el resumen se calcula a partir de los días.",
    );
  });

  it("no omite columnas intermedias vacías ni cambia la identidad del ejercicio", () => {
    const plan = parseWorkoutWorkbook(
      fixture([
        [
          1,
          "Fase 1",
          "Torso",
          ["Flexiones", 3, "MAX"],
          "",
          ["Remo invertido", 4, "10"],
        ],
      ]),
    );
    expect(
      plan.days[0].sections[1].exercises.map((exercise) => [
        exercise.id,
        exercise.name,
      ]),
    ).toEqual([
      ["day-1-exercise-1", "Flexiones"],
      ["day-1-exercise-3", "Remo invertido"],
    ]);
    expect(plan.days[0].sections[1].exercises).toMatchObject([
      { sets: 3, reps: "MAX" },
      { sets: 4, reps: "10" },
    ]);
  });

  it.each([
    [
      [
        [1, "Fase 1", "Torso", "Flexiones"],
        [1, "Fase 1", "Descanso"],
      ],
      /día 1 está repetido/,
    ],
    [[[2, "Fase 1", "Torso", "Flexiones"]], /Falta el día 1/],
    [
      [
        [1, "Fase 1", "Torso", "Flexiones"],
        [3, "Fase 1", "Descanso"],
      ],
      /Falta el día 2/,
    ],
    [[[0, "Fase 1", "Torso", "Flexiones"]], /número entero/],
    [[[1.5, "Fase 1", "Torso", "Flexiones"]], /número entero/],
    [[["abc", "Fase 1", "Torso", "Flexiones"]], /número entero/],
    [[[1, "", "Torso", "Flexiones"]], /Fase debe contener texto/],
    [
      [[1, "Fase 1", "", "Flexiones"]],
      /Tipo de Entrenamiento debe contener texto/,
    ],
    [
      [[1, "Fase 1", "Descanso", "Flexiones"]],
      /Descanso, pero contiene ejercicios/,
    ],
    [[[1, "Fase 1", "Torso", 42]], /Ejercicio 1 debe contener texto/],
    [[[1, "Fase 1", "Descanso"]], /solo contiene descansos/],
    [[], /no contiene días/],
  ] as [unknown[][], RegExp][])(
    "rechaza datos contradictorios o incompletos: %j",
    (rows, message) => {
      expect(() => parseWorkoutWorkbook(fixture(rows))).toThrow(message);
    },
  );

  it("rechaza columnas faltantes, reordenadas o con datos adicionales", () => {
    expect(() =>
      parseWorkoutWorkbook(
        fixture([[1, "Fase 1", "Torso", "Flexiones"]], (sheet) => {
          sheet.B1.v = "Tipo";
        }),
      ),
    ).toThrow(/encabezados de la nueva plantilla/);
    expect(() =>
      parseWorkoutWorkbook(
        fixture([[1, "Fase 1", "Torso", "Flexiones"]], (sheet) => {
          sheet.Y1 = { t: "s", v: "Otra columna" };
          sheet["!ref"] = "A1:Y3";
        }),
      ),
    ).toThrow(/datos fuera de la plantilla/);
  });

  it("valida series, repeticiones y detalles sin ejercicio", () => {
    expect(() =>
      parseWorkoutWorkbook(
        fixture([[1, "Fase 1", "Torso", ["Flexiones", -1, 12]]]),
      ),
    ).toThrow(/Series del Ejercicio 1/);
    expect(() =>
      parseWorkoutWorkbook(
        fixture([[1, "Fase 1", "Torso", ["Flexiones", 3, ""]]]),
      ),
    ).toThrow(/Repeticiones del Ejercicio 1/);
    expect(() =>
      parseWorkoutWorkbook(
        fixture([[1, "Fase 1", "Torso", ["-", 3, 12]]]),
      ),
    ).toThrow(/está vacío, pero contiene Series o Repeticiones/);
  });

  it.each([0, 1, 6, 7, 8, 12, 300])("importa todos los ejercicios de una plantilla con %i bloques", (count) => {
    const exercises = Array.from({ length: count }, (_, index) => [`Movimiento ${index + 1}`, index + 1, "12"]);
    const plan = parseWorkoutWorkbook(fixture([[1, "Fase 1", "Torso", ...exercises]], undefined, count));
    expect(plan.days[0].sections[1].exercises.map(({ name, sets, reps }) => [name, sets, reps])).toEqual(exercises);
    expect(plan.days[0].estimatedMinutes).toBe(count * 5);
  });

  it("admite días con distintas cantidades y huecos entre bloques", () => {
    const exercises = Array.from({ length: 8 }, (_, index) => [`Movimiento ${index + 1}`, index + 1, "12"]);
    const plan = parseWorkoutWorkbook(fixture([
      [1, "Fase 1", "Torso", ...exercises.slice(0, 6)],
      [2, "Fase 1", "Pierna", ...exercises],
      [3, "Fase 1", "Pendiente"],
      [4, "Fase 1", "Torso", "", exercises[0], "", exercises[1]],
    ], undefined, 8));
    expect(plan.days.map((day) => day.sections[1].exercises.length)).toEqual([6, 8, 0, 2]);
  });

  it.each([0, 1, 6, 8, 101, 40000, null])("conserva %s series sin aplicar un mínimo o máximo fijo", (sets) => {
    const plan = parseWorkoutWorkbook(fixture([[1, "Fase 1", "Torso", ["Flexiones", sets, 12]]]));
    expect(plan.days[0].sections[1].exercises[0].sets).toBe(sets);
  });

  it.each([-1, 2.5, "tres", Number.MAX_SAFE_INTEGER + 1])("rechaza cantidades de series inválidas: %s", (sets) => {
    expect(() => parseWorkoutWorkbook(fixture([[1, "Fase 1", "Torso", ["Flexiones", sets, 12]]]))).toThrow(/Series del Ejercicio 1/);
  });

  it("detecta errores en los bloques posteriores al séptimo", () => {
    const rows = [[1, "Fase 1", "Torso", ...Array.from({ length: 12 }, () => ["Flexiones", 3, 12])]];
    expect(() => parseWorkoutWorkbook(fixture(rows, (sheet) => {
      sheet.Y3 = { t: "e", v: 0x07 };
    }, 12))).toThrow(/Y3 contiene un error/);
    expect(() => parseWorkoutWorkbook(fixture(rows, (sheet) => {
      sheet.Y2.v = "Otra columna";
    }, 12))).toThrow(/bloque 8/);
  });

  it("rechaza archivos corruptos, vacíos, CSV renombrados y archivos excesivos", () => {
    expect(() => parseWorkoutWorkbook(new ArrayBuffer(0))).toThrow(/vacío/);
    expect(() =>
      parseWorkoutWorkbook(new TextEncoder().encode("Día,Fase,Tipo").buffer),
    ).toThrow(/xlsx válido/);
    expect(() =>
      parseWorkoutWorkbook(
        new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0]).buffer,
      ),
    ).toThrow(/No se pudo abrir/);
    expect(() =>
      parseWorkoutWorkbook(new ArrayBuffer(5 * 1024 * 1024 + 1)),
    ).toThrow(/5 MB/);
  });

  it("rechaza errores de Excel y fórmulas sin resultados guardados", () => {
    expect(() =>
      parseWorkoutWorkbook(
        fixture([[1, "Fase 1", "Torso", "Flexiones"]], (sheet) => {
          sheet.D3 = { t: "e", v: 0x07 };
        }),
      ),
    ).toThrow(/D3 contiene un error/);
    expect(() =>
      parseWorkoutWorkbook(
        fixture([[1, "Fase 1", "Torso", "Flexiones"]], (sheet) => {
          sheet.D3 = { t: "n", f: "1+1" };
        }),
      ),
    ).toThrow(/D3 contiene (una fórmula sin resultado|un error de Excel)/);
  });

  it("avisa si el Resumen difiere de los días y calcula totales fiables", () => {
    const workbook = read(fixture([[1, "Fase 1", "Torso", "Flexiones"]]), {
      type: "array",
    });
    utils.book_append_sheet(
      workbook,
      utils.aoa_to_sheet([
        ["Indicador", "Total"],
        ["Duración del plan", 84],
        ["Entrenamientos", 48],
      ]),
      "Resumen",
    );
    const plan = parseWorkoutWorkbook(
      write(workbook, { type: "array", bookType: "xlsx" }),
    );
    expect(
      plan.metadata.warnings.some((warning) => warning.includes("no coincide")),
    ).toBe(true);
    expect(summarizePlan(plan).totalDays).toBe(1);
    expect(plan.metadata.summaryRows[1]).toEqual(["Duración del plan", 84]);
  });

  it("rechaza libros ambiguos con más de una hoja de rutina", () => {
    const workbook = read(fixture([[1, "Fase 1", "Torso", "Flexiones"]]), {
      type: "array",
    });
    utils.book_append_sheet(
      workbook,
      workbook.Sheets["Mi rutina"],
      "Segunda rutina",
    );
    expect(() =>
      parseWorkoutWorkbook(
        write(workbook, { type: "array", bookType: "xlsx" }),
      ),
    ).toThrow(/varias hojas/);
  });
});
