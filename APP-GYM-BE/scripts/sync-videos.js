import { syncDriveVideos } from "../src/services/video-sync.service.js";

try {
  console.log("Sincronizando vídeos desde Google Drive…");
  const { report, database } = await syncDriveVideos();
  console.log(
    `Sincronización completada: ${report.matchedExercises}/${report.uniqueExercises} ejercicios distintos, ` +
      `${report.exerciseInstancesUpdated} apariciones actualizadas.`,
  );
  console.log(`Catálogo: ${database.folders} carpetas y ${database.videos} vídeos activos.`);
  if (report.unmatched.length) {
    console.log(`Sin vídeo (${report.unmatched.length}): ${report.unmatched.join(", ")}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
