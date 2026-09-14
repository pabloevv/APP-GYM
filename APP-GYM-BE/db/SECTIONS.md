# Secciones de entrenamiento

El catálogo guarda `exercise_type`: `warmup`, `main` o `cooldown`.
`exercise_type_source` distingue una clasificación por nombre de una selección
manual del administrador. `section_defaults` guarda familia de movimiento,
repeticiones, minutos estimados y orden para la selección automática.

Los nombres de movilidad y activación se clasifican como calentamientos;
estiramientos y posturas de relajación, como vuelta a la calma. El resto queda
en ejercicios. Esta categoría puede corregirse en la ficha del catálogo.
Los filtros y selectores de ejercicios usan la misma categoría.

`completeWorkoutSections` completa secciones vacías de días con ejercicios
principales y sin progreso iniciado. Su selección:

- Usa músculos del bloque principal y pondera principales, secundarios y
  estabilizadores; evita que los auxiliares cambien su propio objetivo.
- Prioriza cobertura muscular, después grupos relacionados y un movimiento
  general suave. Solo toma fichas activas con clasificación muscular válida.
- Evita duplicados por nombre y familia. Las variantes de un mismo estiramiento
  no ocupan varios puestos. No necesita pesas ni máquinas adicionales.
- Elige cinco movimientos por defecto. El editor permite tres, cuatro o cinco.
  Si faltan candidatos pertinentes, utiliza los disponibles sin rellenar con
  movimientos ajenos al objetivo.
- Guarda una serie suave por movimiento. Los tiempos de los auxiliares son
  estimaciones editables; el bloque general dura tres minutos y cada movimiento
  específico aproximadamente un minuto.

`workout_sections.generation` guarda modo, cantidad objetivo, firma y versión.
Las secciones automáticas se actualizan cuando cambia el trabajo principal o un
candidato deja de estar disponible. Las ediciones manuales se conservan, incluso
si dejan una sección vacía. «Asignar según músculos» vuelve a activar la selección
automática al guardar. Días iniciados, completados o con registros no se modifican.

La lectura y el guardado del espacio de trabajo persisten las secciones tanto en
`user_app_state` como en las tablas relacionales. La actualización de datos antiguos
modifica únicamente secciones automáticas nuevas o cambiadas, bajo bloqueo de la
cuenta y en una transacción. No reconstruye el bloque principal ni sus registros.

```sh
npm run sync-muscle-classifier
npm run migrate-sections
```

La migración crea una copia previa en el directorio temporal, clasifica el catálogo,
agrega cinco fichas auxiliares si faltan y completa los espacios de trabajo existentes.
El backend utiliza la conexión PostgreSQL ya configurada, incluido el túnel SSH.

Referencias para distinguir preparación dinámica y cierre gradual:
[ACE, calentamiento dinámico](https://www.acefitness.org/continuing-education/prosource/may-2015/5379/do-it-better-dynamic-warm-ups/),
[American Heart Association, calentamiento y vuelta a la calma](https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/warm-up-cool-down).
La puntuación de selección es una regla de producto; no una predicción clínica.
