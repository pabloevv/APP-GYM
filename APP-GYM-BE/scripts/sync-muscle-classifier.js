// Keep the browser's offline classifier identical to the API implementation.
// Generated copies are committed so both Docker images build independently.
import { mkdir, copyFile } from "node:fs/promises";
const target = new URL("../../APP-GYM-FE/src/lib/anatomy/", import.meta.url);
await mkdir(target, { recursive: true });
for (const file of ["muscle-catalog.js", "muscle-inference.js", "exercise-normalizer.js", "exercise-sections.js"]) {
  await copyFile(new URL(`../src/utils/${file}`, import.meta.url), new URL(file, target));
}
console.log("Clasificador muscular sincronizado con frontend.");
