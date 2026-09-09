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
```

`CORS_ORIGINS` admite varios orígenes separados por coma. El valor `*` permite cualquier origen y solo se recomienda para desarrollo.

## API v1

- `GET /api/v1/health`: comprueba el estado del servicio.
- `GET /api/v1/app-data`: obtiene rutinas y progreso.
- `PUT /api/v1/app-data`: reemplaza el estado persistido después de validarlo.

El contrato OpenAPI está en `openapi.yaml`. Los datos se guardan en `data/app-data.json`; si no existe, se crea desde `data/default-plan.json`.
