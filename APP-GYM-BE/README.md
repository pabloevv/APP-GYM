# Pulso Training API

Backend independiente construido con Node.js y Express. No importa código, tipos ni recursos del frontend.

## Ejecutar

```bash
cd APP-GYM-BE
npm install
npm start
```

La API se publica por defecto en `http://localhost:3001`. `npm run dev` activa reinicio automático y `npm run stop` libera el puerto configurado.

Puedes copiar `.env.example` como `.env` para cambiar la configuración:

```dotenv
PORT=3001
CORS_ORIGINS=http://localhost:5173
GOOGLE_DRIVE_API_KEY=tu_clave_de_api
HORIZONTAL_FOLDER_ID=1M7P3M_fGk-NcP8nM6I8CWImgM-AD20Y4
VERTICAL_FOLDER_ID=1guoZ-uIDa5UgMZ_oUuyQal2xhHlIJqn1
SYNC_VIDEOS_ON_START=true
```

`CORS_ORIGINS` admite varios orígenes separados por coma. El valor `*` permite cualquier origen y solo se recomienda para desarrollo.

## API v1

- `GET /api/v1/health`: comprueba el estado del servicio.
- `GET /api/v1/auth/session`: devuelve la sesión o indica que falta el alta inicial.
- `POST /api/v1/auth/setup`: crea la cuenta administradora inicial con el nombre elegido; exige `ADMIN_SETUP_TOKEN` si está configurado.
- `POST /api/v1/auth/register`: registra cuentas con rol `member` después del alta inicial; el usuario debe ser único (sin distinguir mayúsculas).
- `POST /api/v1/auth/login` y `POST /api/v1/auth/logout`: administran la sesión segura.
- `GET /api/v1/app-data`: obtiene rutinas y progreso.
- `PUT /api/v1/app-data`: reemplaza el estado persistido después de validarlo.
- `GET /api/v1/exercises`: consulta el catálogo normalizado.
- `POST /api/v1/exercises` y `PUT /api/v1/exercises/:id`: administran ejercicios; requieren rol `admin`.
- `POST /api/v1/videos/sync`: vuelve a leer Drive y sincroniza todos los vídeos.

Al arrancar, el backend lee las subcarpetas públicas de Drive, empareja sus nombres con los
ejercicios (incluidas abreviaturas como `incl.`, `manc.` y `máq.`) y guarda todas las tomas.
Las rutinas importadas después también reciben automáticamente el catálogo ya cargado. Define
`SYNC_VIDEOS_ON_START=false` únicamente si quieres ejecutar `npm run sync-videos` de forma manual.

El contrato OpenAPI está en `openapi.yaml`. En Docker, `db/schema.sql` crea el catálogo relacional,
usuarios, sesiones, rutinas y registros por serie. La proyección JSON compatible se inicializa desde
`data/app-data.json` o `data/default-plan.json`. Las repeticiones reales, peso, RIR y segundos por
repetición también quedan en tablas relacionales. El descanso principal de 90 segundos es una regla
fija de la aplicación, no un dato persistido en la rutina.
Cada cuenta conserva sus rutinas y progreso en `user_app_state`, con planes propios en las tablas relacionales.
La migración 3 conserva el estado anterior para el administrador más antiguo. Las cuentas nuevas
reciben una copia del plan predeterminado sin progreso. No se eliminan los usuarios existentes.

El registro e inicio de sesión requieren PostgreSQL también en desarrollo (`PGHOST` o `DATABASE_URL`).
Sin PostgreSQL, el almacenamiento JSON sigue disponible para scripts, pero ya no se inicia sesión
automáticamente con una cuenta de desarrollo.

## Datos compartidos de nutrición

Nutrición reutiliza `user_profiles` para fecha de nacimiento, estatura y peso actual, y
`user_weight_logs` para el historial. La edad se calcula desde la fecha de nacimiento;
el cliente no puede sustituir esos datos enviando copias en un perfil de nutrición.
`user_nutrition` conserva preferencias, registros y resultados calculados sin duplicar
los datos físicos. Un cambio de datos físicos invalida las estimaciones anteriores.
La migración 11 completa estatura o peso faltantes desde perfiles de nutrición antiguos,
conserva los valores existentes y mueve los pesos diarios al historial compartido.
No convierte una edad declarada en una fecha de nacimiento inventada: si falta esa fecha,
el usuario debe completarla en Mi perfil antes de crear su estrategia.

## Pruebas

`npm test` ejecuta las pruebas unitarias. Para incluir registro, sesiones, aislamiento de datos y
migración, ejecuta `TEST_DATABASE_URL=postgresql://usuario:clave@localhost:5432/postgres npm test`.
La cuenta de pruebas debe poder crear bases de datos: la prueba crea una base temporal independiente
y la elimina al terminar.
