# APP GYM

Este repositorio contiene dos aplicaciones físicamente separadas. Ninguna importa archivos de la otra; se comunican exclusivamente mediante la API HTTP versionada.

| Carpeta | Aplicación | Inicio |
| ------- | ---------- | ------ |
| `APP-GYM-FE/` | Frontend React + Vite | `npm run dev` |
| `APP-GYM-BE/` | Backend Node.js + Express | `npm start` |

## Desarrollo local

Terminal del backend:

```bash
cd APP-GYM-BE
npm install
npm start
```

Terminal del frontend:

```bash
cd APP-GYM-FE
npm install
npm run dev
```

El frontend usa por defecto `http://localhost:3001/api/v1`. Cada carpeta incluye su propio README y `.env.example` con las opciones de despliegue independiente.
