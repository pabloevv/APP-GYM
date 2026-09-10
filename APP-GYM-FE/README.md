# Pulso

Aplicación de entrenamiento pensada para el celular, con biblioteca de rutinas, calendario de días, seguimiento de ejercicios, mapa muscular y vídeos con distintas vistas. Incluye la plantilla `Plan_Grefg_84_Dias_Ejercicios_Exactos_Series_y_Repeticiones.xlsx`: **84 días, 48 entrenamientos, 36 descansos y 325 ejercicios**, distribuidos en 12 semanas y 3 fases.

## Iniciar el frontend

Necesitas **Node.js 22.12 o superior** y una API compatible. Desde esta carpeta:

```bash
npm install
npm run dev
```

Abre la dirección que muestra Vite, normalmente `http://localhost:5173`. Por defecto este cliente consume `http://localhost:3001/api/v1`.

El frontend solo conoce la URL pública de la API. Para apuntarlo a cualquier servidor compatible, copia `.env.example` como `.env.local` y cambia:

```dotenv
VITE_API_URL=https://api.ejemplo.com/api/v1
```

`Ctrl+C` debe cerrar Vite. Si Windows deja una instancia anterior ejecutándose, `npm run stop` libera el puerto `5173`.

Para generar y revisar la versión de producción:

```bash
npm run build
npm run preview
```

La compilación se genera en `dist/` y puede publicarse de forma independiente en una CDN o alojamiento estático. `VITE_API_URL` debe definirse antes de compilar.

## Arquitectura desacoplada

La comunicación entre aplicaciones ocurre exclusivamente por HTTP mediante la API versionada `/api/v1`:

| Aplicación | Responsabilidad | Dependencias |
| ---------- | --------------- | ------------ |
| Frontend React/Vite | Interfaz, importación de Excel y estado visual | URL de la API mediante `VITE_API_URL` |
| API HTTP externa | Validación, persistencia y exposición de datos | Ninguna dependencia de archivos compartidos |

La misma API puede ser consumida por esta web, una aplicación móvil, un reloj inteligente o cualquier cliente HTTP.

## Importar otra rutina

En **Importar rutina**, descarga la plantilla o utiliza una copia del Excel incluido. Selecciona el archivo, revisa los días detectados, asigna un nombre y objetivo, y pulsa **Guardar nueva rutina**. La nueva rutina aparecerá en **Mis rutinas** y se seleccionará como plan activo.

El archivo debe ser `.xlsx`, de hasta **5 MB**, y conservar sus dos filas de encabezado. Las primeras tres columnas identifican el día y después aparecen tantos bloques de tres columnas como necesite la rutina:

| Columnas | Encabezado | Contenido |
| -------- | ---------- | --------- |
| A | Día | Número entero consecutivo, comenzando en 1. |
| B | Fase | Nombre de la fase, por ejemplo `Fase 1`. |
| C | Tipo de Entrenamiento | Nombre de la sesión o `Descanso`. |
| D–F | Ejercicio 1 | `Ejercicio`, `Series`, `Repeticiones`. |
| G–I | Ejercicio 2 | `Ejercicio`, `Series`, `Repeticiones`. |
| J–L | Ejercicio 3 | `Ejercicio`, `Series`, `Repeticiones`. |
| M–O | Ejercicio 4 | `Ejercicio`, `Series`, `Repeticiones`. |
| P–R | Ejercicio 5 | `Ejercicio`, `Series`, `Repeticiones`. |
| S–U | Ejercicio 6 | `Ejercicio`, `Series`, `Repeticiones`. |
| V–X | Ejercicio 7 | `Ejercicio`, `Series`, `Repeticiones`. |

Cada fila representa un día y puede tener cualquier cantidad de ejercicios, incluso ninguno. Añade o elimina bloques completos y numéralos consecutivamente (Ejercicio 1, Ejercicio 2, etc.). Las series pueden ser cualquier entero no negativo, sin un máximo fijo; si no están especificadas, deja la celda vacía. Cada ejercicio conserva sus repeticiones, que pueden ser valores como `12`, `MAX` o `20 s`. Los espacios no utilizados pueden quedar vacíos o usar `-` en el nombre. Los días de `Descanso` no pueden contener ejercicios, series ni repeticiones. Se permiten filas completamente vacías. No se admiten días repetidos, huecos en la numeración ni bloques incompletos o datos sin sus encabezados correspondientes.

El nombre de la hoja puede cambiar y el plan puede tener una duración distinta de 84 días, hasta 3660 días. Debe existir una sola hoja con esta estructura. Si existe una hoja **Resumen**, se conserva como metadatos; si falta o sus totales difieren, se avisa y se calculan los totales a partir de los días importados.

El Excel se lee dentro del navegador con SheetJS. El archivo no se envía a ningún servidor. Cada importación crea una rutina independiente y conserva las anteriores.

## Completar ejercicios y vídeos

Las tres secciones de cada entrenamiento son **Calentamiento**, **Principal** y **Vuelta a la calma**. El archivo original solo contiene los ejercicios principales: calentamiento y vuelta a la calma quedan pendientes hasta añadir sus ejercicios mediante **Añadir ejercicio**.

El botón de edición de cada ejercicio permite configurar nombre, series, repeticiones, descanso, duración estimada, material y notas. Estos cambios afectan a ese ejercicio en el día seleccionado. Añadir un ejercicio a un día completado vuelve a dejar el día pendiente.

Para configurar demostraciones:

1. Abre la ficha del ejercicio y pulsa **Añadir vídeo**.
2. Escribe un nombre para la vista, como Frontal, Lateral o Posterior.
3. Selecciona vídeo vertical 9:16 u horizontal 16:9 y añade un enlace público a MP4, WebM o YouTube.
4. Guarda la vista. Utiliza el botón **+** para añadir otros ángulos y los botones de vista para cambiar entre ellos.

Las vistas se comparten entre los ejercicios con el mismo nombre dentro de esa rutina. Se pueden editar y eliminar. Se guardan los enlaces; la aplicación no sube ni almacena los archivos de vídeo. El reproductor adapta su espacio al dispositivo y mantiene el vídeo completo, sin recortar el movimiento. La reproducción depende de que el enlace siga disponible y de que el proveedor permita reproducirlo.

La nueva plantilla importa exactamente el nombre, las series y las repeticiones de cada ejercicio. No incluye vídeos, pausas entre series ni duración. La duración continúa como una **estimación de 5 minutos por ejercicio**: se suma por sección y por sesión, y no cuenta las secciones aún vacías. El material y los músculos se deducen de forma orientativa del nombre del ejercicio; no son datos presentes en el Excel. El mapa muestra las vistas frontal y posterior; cuando un ejercicio no tiene grupos identificados, se indica.

## Guardado y alcance

Las rutinas, sus cambios, los enlaces de vídeo y el progreso se envían a la API configurada. Permanecen al recargar y pueden compartirse entre dispositivos que accedan al mismo servidor.

La API actual todavía no ofrece cuentas ni autenticación: cualquier cliente con acceso comparte los datos. Conserva los Excel originales; permiten volver a importar rutinas, pero no recuperan el progreso ni las ediciones guardadas en el servidor.

## Verificaciones

```bash
npm test
```

Las pruebas del importador comparan los 84 días, 325 ejercicios, series y repeticiones con el Excel real, y cubren archivos inválidos, columnas, numeración, descansos contradictorios y diferencias en el resumen.

Para ejecutar las pruebas de navegador con Playwright, instala Chromium una vez y ejecuta:

```bash
npx playwright install chromium
npm run test:e2e
```

En Linux, si faltan bibliotecas del sistema, Playwright permite instalarlas con `npx playwright install --with-deps chromium`.

## Archivos principales y documentación

| Archivo                                  | Función                                               |
| ---------------------------------------- | ----------------------------------------------------- |
| `src/App.tsx`                            | Navegación, rutina, calendario, progreso y edición.   |
| `src/components/ImportPanel.tsx`         | Selección, revisión y guardado de un Excel.           |
| `src/components/ExercisePlayer.tsx`      | Reproductor y administración de vistas.               |
| `src/components/MuscleMap.tsx`           | Diagrama muscular frontal y posterior.                |
| `src/lib/excel.ts`                       | Lectura, validación, estimaciones y resumen del plan. |
| `src/lib/storage.ts`                     | Tipos de estado y utilidades de presentación.         |
| `src/lib/api.ts`                         | Cliente HTTP del frontend para la API.                |
| `src/types.ts`                           | Modelo de rutinas, días, secciones y ejercicios.      |
| `public/Plan_Grefg_84_Dias_Ejercicios_Exactos_Series_y_Repeticiones.xlsx` | Nueva plantilla descargable desde la interfaz. |

El mapa utiliza [react-body-highlighter](https://github.com/giavinh79/react-body-highlighter), una biblioteca de modelos SVG con vistas anterior y posterior. La importación utiliza [SheetJS Community Edition](https://docs.sheetjs.com/), instalada desde su [distribución oficial](https://docs.sheetjs.com/docs/getting-started/installation/). El resto de la interfaz está construido con React, TypeScript, Vite, CSS y los iconos de Lucide.

Las fotografías de ambiente proceden de Unsplash: [zona de pesas](https://images.unsplash.com/photo-1534438327276-14e5300c3a48) y [entrenamiento](https://images.unsplash.com/photo-1517836357463-d25dfeac3438). Se sirven localmente desde `public/images`. Las tipografías DM Sans y Manrope también se sirven localmente, desde `public/fonts`.

La referencia visual y de navegación se revisó directamente en la sesión de Fuertafit del usuario: Mi plan, Ver plan, días completados, detalle de rutina y sus tres secciones. La identidad Pulso y sus recursos visuales son propios de esta implementación.
