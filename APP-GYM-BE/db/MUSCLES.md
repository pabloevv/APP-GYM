# Catálogo y clasificación muscular

`src/utils/muscle-catalog.js` define 17 grupos y 35 subdivisiones del mapa corporal.
`muscles` conserva los códigos usados por las rutinas; `anatomical_muscles` guarda
las subdivisiones y sus regiones SVG. `muscle_anatomy` relaciona ambos catálogos.
`exercise_muscles` guarda función, énfasis y regiones concretas por ejercicio.

El manguito rotador se registra como grupo independiente y se identifica por
nombre. El SVG de origen no incluye sus regiones: la interfaz lo indica sin
colorear deltoides como sustituto. Referencia anatómica:
[AAOS, programa de acondicionamiento del hombro](https://www.orthoinfo.org/recovery/rotator-cuff-and-shoulder-conditioning-program).
Para consultar movimientos y sus regiones generales:
[biblioteca de ejercicios de ACE](https://www.acefitness.org/resources/everyone/exercise-library/).

La API aplica el mismo clasificador a ejercicios principales, calentamientos y
estiramientos. La sección de la rutina no determina por sí sola un músculo.

Orden de resolución:

1. Nombre canónico o alias normalizado de un ejercicio existente: reutilizar su
   clasificación persistida. Las correcciones manuales tienen prioridad.
2. Reglas de movimientos con exclusiones y prioridad por especificidad. Por
   ejemplo, curl femoral precede a curl de bíceps; press militar precede a press
   de pecho. Un empate entre movimientos incompatibles requiere revisión.
3. Estiramientos que nombran músculos: clasificar por el objetivo anatómico.
4. Menciones anatómicas genéricas o asignaciones antiguas: conservar una propuesta
   y marcarla para revisión. Nombres desconocidos no reciben músculos inventados.

La confianza es una puntuación heurística, no una probabilidad validada.
`exercises.muscle_assignment` registra origen, regla, versión y revisión pendiente.
Al guardar una ficha activa pendiente de revisión, se requiere confirmar músculos.
Puede guardarse como borrador mientras falta información. Los ejercicios antiguos
con nombres ambiguos siguen disponibles y aparecen en el filtro de pendientes.

En el catálogo, **Confirmar selección** fija una asignación manual; **Volver a
detectar** permite volver a las reglas. Los alias se agregan sin quitar nombres
históricos y no pueden pertenecer a dos ejercicios distintos.

El clasificador frontal se genera a partir de la implementación de la API y se
versiona para permitir que cada imagen Docker se construya independientemente:

```sh
npm run sync-muscle-classifier
```

Después de cambiar reglas o catálogos, incrementar `CLASSIFIER_VERSION` y ejecutar
el comando anterior. Las asignaciones manuales se conservan al reclasificar.
Para aplicar catálogo y actualización de ejercicios existentes a PostgreSQL:

```sh
npm run migrate-muscles
```

La inicialización de la API también realiza esta operación. La actualización usa
una transacción y un bloqueo asesor; no modifica series, vídeos ni registros.
No cambia las copias JSON históricas: al cargar una rutina se incorporan los datos
actuales del catálogo y se persisten con el siguiente guardado de la rutina.
