// Run tests in isolated databases; the configured application DB is never reset.
import { spawn } from 'node:child_process';

const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || 'postgresql://localhost/postgres');
if (!process.env.TEST_DATABASE_URL && !process.env.DATABASE_URL) {
  url.hostname = process.env.PGHOST || 'localhost';
  url.port = process.env.PGPORT || '5432';
  url.username = process.env.PGUSER || 'postgres';
  url.password = process.env.PGPASSWORD || '';
  url.pathname = `/${process.env.PGDATABASE || 'postgres'}`;
}
const child = spawn(process.execPath, ['--test', ...process.argv.slice(2)], {
  env: { ...process.env, TEST_DATABASE_URL: url.toString() }, stdio: 'inherit',
});
child.on('exit', (code) => { process.exitCode = code ?? 1; });
child.on('error', () => { console.error('No se pudieron iniciar las pruebas.'); process.exitCode = 1; });
