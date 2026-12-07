# Pulso Training en Docker

## Preparación

Crea el archivo de configuración de Docker en la raíz:

```bash
cp .env.docker.example .env
```

En PowerShell:

```powershell
Copy-Item .env.docker.example .env
```

Cambia obligatoriamente `POSTGRES_PASSWORD` y `ADMIN_SETUP_TOKEN` por valores largos, aleatorios
y privados antes de publicar el servidor. El segundo es un código de un solo uso que la pantalla
inicial solicitará al crear la primera cuenta administradora.

El backend seguirá leyendo las credenciales de Drive desde `APP-GYM-BE/.env`. Como mínimo deben
existir:

```dotenv
GOOGLE_DRIVE_API_KEY=...
HORIZONTAL_FOLDER_ID=1M7P3M_fGk-NcP8nM6I8CWImgM-AD20Y4
VERTICAL_FOLDER_ID=1guoZ-uIDa5UgMZ_oUuyQal2xhHlIJqn1
SYNC_VIDEOS_ON_START=true
```

La clave de Drive se inyecta exclusivamente mediante `APP-GYM-BE/.env`, sin valor
predeterminado en Compose. Define ahí la clave nueva antes de recrear el backend.
Los demás ajustes de Docker se configuran en el `.env` de la raíz. No publiques ninguno
de los dos archivos `.env`.

El archivo `.env` no se copia dentro de las imágenes ni se guarda en Git; Docker Compose lo
inyecta solamente al contenedor del backend.

## Construir y ejecutar

```bash
docker compose up --build -d
```

La aplicación queda disponible en `http://localhost`. Para usar otro puerto:

```bash
APP_PORT=8080 docker compose up --build -d
```

En PowerShell:

```powershell
$env:APP_PORT=8080
docker compose up --build -d
```

## Operación

```bash
docker compose ps
docker compose logs -f
docker compose restart
docker compose down
```

Las rutinas y el progreso se guardan en PostgreSQL dentro del volumen
`pulso-training-postgres`. En el primer arranque, si la base está vacía, el backend importa el
estado actual de `APP-GYM-BE/data/app-data.json`.

El esquema relacional está en `APP-GYM-BE/db/schema.sql` y se ejecuta de forma idempotente al
arrancar el backend, incluso si el volumen ya existía. Incluye usuarios/sesiones, catálogo y alias,
músculos y enfoque, técnica, recomendaciones, carpetas y vídeos de Drive, rutinas y el rendimiento
real de cada serie (repeticiones, peso, RIR y segundos por repetición). Las rutinas referencian el
catálogo mediante claves foráneas.

El descanso del bloque principal es una regla fija de interfaz de **1:30**; no se almacena como un
campo editable en la rutina.

`docker compose down` conserva la base de datos. No uses `docker compose down -v` salvo que
realmente quieras eliminarla.

Para crear un respaldo:

```bash
docker compose exec -T db pg_dump -U admin app_gym_db > pulso-training-backup.sql
```

El navegador solicita `/api/v1`; Nginx envía esas peticiones al backend por la red interna de
Docker. Por eso no se debe configurar `VITE_API_URL` con `localhost:3001` dentro del despliegue.

## Uso de memoria

Los límites están pensados para una máquina de 1 GB: PostgreSQL 256 MB, backend 256 MB y Nginx
64 MB. PostgreSQL usa 64 MB de `shared_buffers`, un máximo de 20 conexiones y 2 MB de `work_mem`.
