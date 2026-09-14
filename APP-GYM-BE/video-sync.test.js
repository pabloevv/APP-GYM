import assert from "node:assert/strict";
import test from "node:test";
import { matchExerciseFolders, normaliseExerciseName } from "./src/services/video-sync.service.js";

const folders = [
  { id: "1", name: "PRESS BANCA HORIZONTAL MANCUERNAS" },
  { id: "2", name: "PRESS PECHO INCLINADO MÁQUINA" },
  { id: "3", name: "REMO UNILATERAL CON RODILLA APOYADA" },
  { id: "4", name: "ELEVACIÓN LATERAL POLEA" },
  { id: "5", name: "DESPLAZAMIENTO LATERAL + ELEVACIÓN TALONES" },
];

test("normaliza tildes, abreviaturas, plurales y sinónimos del plan", () => {
  assert.equal(
    normaliseExerciseName("Press banca horiz. manc."),
    "press pecho horizontal mancuerna",
  );
  assert.equal(normaliseExerciseName("Dominadas asist. prono"), "dominada asistida prono");
});

test("elige la subcarpeta exacta aunque el ejercicio esté abreviado", () => {
  assert.deepEqual(
    matchExerciseFolders("Press banca horiz. manc", folders).map(({ id }) => id),
    ["1"],
  );
  assert.deepEqual(
    matchExerciseFolders("Remo unilateral rodill", folders).map(({ id }) => id),
    ["3"],
  );
});

test("no enlaza movimientos distintos solo por compartir palabras", () => {
  assert.deepEqual(
    matchExerciseFolders("Elevación lat. polea", folders).map(({ id }) => id),
    ["4"],
  );
});

test("sincroniza CURL DE BÍCEPS POLEA AGARRE MARTILLO con carpetas de Drive", () => {
  assert.equal(
    normaliseExerciseName("CURL DE BÍCEPS POLEA AGARRE MARTILLO"),
    "curl biceps polea martillo",
  );
  assert.equal(
    normaliseExerciseName("CURL DE BÍCEPS POLEA MARTILLO"),
    "curl biceps polea martillo",
  );
  assert.equal(
    normaliseExerciseName("Curl bicep polea agarre neutro"),
    "curl biceps polea neutro",
  );

  const curlFolders = [
    { id: "10", name: "CURL DE BÍCEPS POLEA MARTILLO" },
    { id: "11", name: "CURL MARTILLO POLEA" },
    { id: "12", name: "PRESS BANCA MANCUERNAS" },
  ];

  assert.deepEqual(
    matchExerciseFolders("CURL DE BÍCEPS POLEA AGARRE MARTILLO", curlFolders).map(({ id }) => id),
    ["10"],
  );

  // También enlaza con alta confianza cuando la carpeta es más concisa
  const conciseFolders = [
    { id: "11", name: "CURL MARTILLO POLEA" },
    { id: "12", name: "PRESS BANCA MANCUERNAS" },
  ];
  assert.deepEqual(
    matchExerciseFolders("CURL DE BÍCEPS POLEA AGARRE MARTILLO", conciseFolders).map(({ id }) => id),
    ["11"],
  );
});
