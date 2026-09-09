import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { read, utils, write, type WorkSheet } from "xlsx";
import basePlan from "../data/default-plan.json";
import type { Plan } from "../types";
import { parseWorkoutWorkbook, summarizePlan, TEMPLATE_HEADERS } from "./excel";

const realFile = readFileSync(
  new URL("../../Plan_Entrenamiento_84_Dias.xlsx", import.meta.url),
);
const realBuffer = realFile.buffer.slice(
  realFile.byteOffset,
  realFile.byteOffset + realFile.byteLength,
) as ArrayBuffer;

function fixture(
  rows: unknown[][],
  edit?: (sheet: WorkSheet) => void,
): ArrayBuffer {
  const workbook = utils.book_new();
  const sheet = utils.aoa_to_sheet([Array.from(TEMPLATE_HEADERS), ...rows]);
  edit?.(sheet);
  utils.book_append_sheet(workbook, sheet, "Mi rutina");
  return write(workbook, { type: "array", bookType: "xlsx" });
}

describe("importación de la plantilla de entrenamiento", () => {
  it("importa los 84 días reales y conserva cada ejercicio, fase y día de descanso", () => {
    const plan = parseWorkoutWorkbook(
      realBuffer,
      "Plan_Entrenamiento_84_Dias.xlsx",
    );
    expect(summarizePlan(plan)).toEqual({
      totalDays: 84,
      trainingDays: 48,
      restDays: 36,
      weeks: 12,
      phases: ["Fase 1", "Fase 2", "Fase 3"],
      exerciseCount: 332,
      uniqueExercises: 64,
    });
    const workbook = read(realBuffer, { type: "array" });
    const sourceRows = utils
      .sheet_to_json<
        unknown[]
      >(workbook.Sheets["Plan 84 días"], { header: 1, defval: "" })
      .slice(1);
    expect(plan.days).toHaveLength(sourceRows.length);
    plan.days.forEach((day, index) => {
      const source = sourceRows[index];
      expect(day.day).toBe(Number(source[0]));
      expect(day.phase).toBe(source[1]);
      expect(day.type).toBe(source[2]);
      expect(
        day.sections[1].exercises.map((exercise) => exercise.name),
      ).toEqual(source.slice(3).filter(Boolean));
      expect(day.isRest).toBe(source[2] === "Descanso");
    });
    expect(plan.metadata.summaryRows).toHaveLength(9);
    expect(plan.metadata.warnings).toHaveLength(2);
  });

  it("el plan inicial coincide íntegramente con el importador y el Excel real", () => {
    const imported = parseWorkoutWorkbook(
      realBuffer,
      "Plan_Entrenamiento_84_Dias.xlsx",
    );
    expect(basePlan.days).toEqual(imported.days);
    expect(basePlan.metadata).toEqual(imported.metadata);
    expect(summarizePlan(basePlan as Plan)).toEqual(summarizePlan(imported));
  });

  it("marca las inferencias y no inventa series, vídeos o secciones ausentes", () => {
    const plan = parseWorkoutWorkbook(realBuffer);
    const first = plan.days[0];
    expect(first.sections.map((section) => section.id)).toEqual([
      "warmup",
      "main",
      "cooldown",
    ]);
    expect(first.sections[0].exercises).toEqual([]);
    expect(first.sections[2].exercises).toEqual([]);
    expect(first.estimatedMinutes).toBe(35);
    expect(first.durationIsEstimated).toBe(true);
    expect(first.materialIsInferred).toBe(true);
    expect(first.sections[1].exercises[0]).toMatchObject({
      sets: null,
      reps: null,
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
      fixture([[1, "Fase 1", "Torso", "Flexiones", "", "Remo invertido"]]),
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
    [[[1, "Fase 1", "Torso"]], /necesita al menos un ejercicio/],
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
    ).toThrow(/primera fila/);
    expect(() =>
      parseWorkoutWorkbook(
        fixture([[1, "Fase 1", "Torso", "Flexiones"]], (sheet) => {
          sheet.K1 = { t: "s", v: "Otra columna" };
          sheet["!ref"] = "A1:K2";
        }),
      ),
    ).toThrow(/datos fuera de la plantilla/);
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
          sheet.D2 = { t: "e", v: 0x07 };
        }),
      ),
    ).toThrow(/D2 contiene un error/);
    expect(() =>
      parseWorkoutWorkbook(
        fixture([[1, "Fase 1", "Torso", "Flexiones"]], (sheet) => {
          sheet.D2 = { t: "n", f: "1+1" };
        }),
      ),
    ).toThrow(/D2 contiene (una fórmula sin resultado|un error de Excel)/);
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
