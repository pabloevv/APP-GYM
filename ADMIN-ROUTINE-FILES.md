# Archivos de rutinas para administración

En **Usuarios → Ver rutinas y avance**, un administrador puede descargar cada rutina como Excel o JSON. **Asignar rutina a @usuario** permite cargar cualquiera de esos archivos, revisar sus días, editar nombre y objetivo, y elegir si será la rutina activa. La asignación agrega una rutina nueva con identificadores propios; conserva las rutinas y el progreso existentes. Una cuenta sin rutinas recibe únicamente el archivo asignado.

**Preparar prompt para IA** contiene instrucciones editables, el contrato y un ejemplo válido. El borrador se guarda en el navegador para el destinatario. Copia el prompt a la IA que prefieras y carga el archivo `.json` que produzca. No se necesita una conexión ni una clave de IA en Pulso.

## Excel

La plantilla descargable tiene tres hojas. No utiliza un número fijo de ejercicios por día.

| Hoja | Contenido |
| --- | --- |
| Rutina | Columnas `Campo`, `Valor`; claves `version`, `name`, `description`, `category`. |
| Dias | `Día`, `Semana`, `Fase`, `Tipo`, `Descanso`. Una fila por día, incluyendo descansos. |
| Ejercicios | `Día`, `Sección`, `Orden`, `Ejercicio`, `Series`, `Repeticiones`, `Descanso (s)`, `Minutos`, `Peso`, `Unidad`, `Notas`, `Material`, `Músculos`, `Usa peso`. Una fila por ejercicio. |

Los días son consecutivos desde 1. `Sección` admite `warmup`, `main`, `cardio`, `cooldown`. `Orden` es un entero positivo único dentro de cada día/sección. `Descanso` y `Usa peso` admiten booleanos de Excel, TRUE/FALSE o Sí/No. Material y Músculos usan listas JSON en sus celdas, como `["Mancuernas"]` o `["chest", "triceps"]`. Guarda Repeticiones como texto para conservar rangos y unidades. Deja los valores opcionales vacíos cuando no estén especificados. No incluyas fórmulas.

También se acepta la plantilla anterior de dos filas de encabezados con bloques Ejercicio/Series/Repeticiones. Sus ejercicios se importan a la sección principal. Las secciones vacías se conservan sin añadir ejercicios automáticamente.

## JSON para IA

El contrato compartido y el prompt base están en [shared/routine-transfer.js](shared/routine-transfer.js). El archivo contiene un único objeto JSON UTF-8, sin Markdown ni comentarios:

```json
{
  "version": 1,
  "name": "Rutina personalizada",
  "description": "Dos sesiones diferentes y un descanso",
  "category": "strength",
  "days": [
    {
      "day": 1,
      "phase": "Fase 1",
      "type": "Tren superior",
      "isRest": false,
      "sections": [
        {
          "id": "main",
          "exercises": [
            { "name": "Press de banca con mancuernas", "sets": 3, "reps": "8-12", "restSeconds": 90 },
            { "name": "Remo con mancuerna", "sets": 4, "reps": "10 por lado", "restSeconds": 60 }
          ]
        }
      ]
    },
    { "day": 2, "type": "Descanso", "isRest": true, "sections": [] },
    {
      "day": 3,
      "type": "Pierna",
      "isRest": false,
      "sections": [
        { "id": "main", "exercises": [{ "name": "Sentadilla goblet", "sets": 4, "reps": "6-8" }] }
      ]
    }
  ]
}
```

- `category`: muscle, tone, weight-loss, recomposition, volleyball, strength o home.
- Nombre de rutina, fase, tipo y nombre de ejercicio: máximo 180 caracteres; descripción y notas: máximo 2000.
- `week` es opcional y se calcula a partir del número de día. `phase` omitida usa Fase 1.
- Los ejercicios pueden variar en cantidad, series y repeticiones entre días y secciones. `sets` admite entero 0–1000000 o null; `reps` es texto no vacío de hasta 100 caracteres.
- Opcionales por ejercicio: `restSeconds` (entero 0–3600 o null), `estimatedMinutes` (entero 1–240, predeterminado 5), `targetWeight` (0–99999 o null), `weightUnit` (kg/lb, predeterminado kg), `notes`, `material`, `muscles`, `supportsWeight`. Las listas tienen hasta 30 textos de máximo 100 caracteres; los códigos musculares válidos están en el prompt.
- Máximo 5 MB, 3660 días y 10000 ejercicios por archivo. No hay un límite fijo de siete ejercicios por día. No se aceptan días duplicados, huecos, secciones repetidas, ejercicios en descansos, rutinas con solo descansos ni campos desconocidos.
- Los archivos contienen prescripciones; no incluyen credenciales, perfil físico ni historial de progreso.

## API y verificación

Los dos endpoints requieren una sesión activa con rol admin:

- `GET /api/v1/admin/users/:id/routines/:planId/export` devuelve `{ userId, routine }` usando el contrato del archivo.
- `POST /api/v1/admin/users/:id/routines` recibe `{ routine, sourceFile, makeActive }` y devuelve `{ userId, routineId }`. El servidor valida de nuevo el archivo y agrega la rutina bajo el bloqueo de escritura del usuario. La propiedad de la rutina y las preferencias quedan listas en la misma transacción; el trabajador existente proyecta los ejercicios desde el último estado guardado.

La lectura y el guardado del espacio del usuario devuelven `knownPlanIds`. Una pestaña antigua conserva las nuevas asignaciones que todavía no ha cargado; después de cargarlas, el usuario puede eliminarlas desde su biblioteca. Esta protección también conserva el progreso y la selección activa de una nueva asignación mientras se guarda desde una pestaña anterior.

Las pruebas de `routine-files.test.ts` verifican Excel, JSON y el contrato. `admin-routine-files.spec.ts` cubre descargas, prompt editable, carga, recuperación y anchos 320/390/1440. `admin-routines.test.js` usa una base de datos temporal para comprobar permisos, aislamiento, conservación de progreso e historial y asignaciones concurrentes.

Docker Compose construye ambas imágenes desde la raíz del repositorio para incluir `shared/`. Para construir una imagen individual desde esa raíz, utiliza `docker build -f APP-GYM-BE/Dockerfile .` o `docker build -f APP-GYM-FE/Dockerfile .`.
