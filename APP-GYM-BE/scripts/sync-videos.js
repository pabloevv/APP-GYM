import { syncDriveVideos } from "../src/services/video-sync.service.js";

try {
  console.log("Sincronizando vídeos desde Google Drive…");
  const { report } = await syncDriveVideos();
  console.log(
    `Sincronización completada: ${report.matchedExercises}/${report.uniqueExercises} ejercicios distintos, ` +
      `${report.exerciseInstancesUpdated} apariciones actualizadas.`,
  );
  if (report.unmatched.length) {
    console.log(`Sin vídeo (${report.unmatched.length}): ${report.unmatched.join(", ")}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
