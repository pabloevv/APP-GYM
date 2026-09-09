import kill from "kill-port";

const port = Number(process.env.PORT || 3001);

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  console.error(`PORT no es válido: ${process.env.PORT}`);
  process.exit(1);
}

try {
  await kill(port);
  console.log(`Puerto ${port} disponible.`);
} catch (error) {
  console.error(`No se pudo liberar el puerto ${port}:`, error);
  process.exit(1);
}
