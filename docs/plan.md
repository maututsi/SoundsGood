# Plan de desarrollo de Sounds Good

Plan por etapas para llegar a la app de los mockups (`mockups/`). La arquitectura del motor de audio está en [`arquitectura-motor.md`](arquitectura-motor.md).

**Alcance de este semestre:** solo la app de Electron (el CLI del motor queda fuera), un backend que corre en local con Docker, y exportación a formatos sencillos (WAV, FLAC y OGG).

---

## Regla de pruebas

**Cada incremento que agregue comportamiento lleva al menos una prueba automática que lo cubra.** Un incremento sin prueba no está terminado. Cada paso de este plan indica qué prueba lo cierra.

| Capa | Herramienta | Qué se prueba | Comando |
|---|---|---|---|
| Motor C++ (`core/`, `audio/`) | Catch2 + CTest | Modelo, comandos, mezcla, DSP, grabación y exportación. El audio se prueba **sin tarjeta de sonido**: se renderiza offline una señal conocida (p. ej. un seno) y se comparan las muestras | `ctest --test-dir <build> -C Release` |
| Addon N-API | `node:test` | Que el `.node` cargue en Node y en `electron.exe`, y que la API de JS responda | `npm test` en `audio-engine/` |
| Proceso principal de Electron | Vitest | Servicios de TS (proyectos en disco, papelera, configuración) usando carpetas temporales | `npm test` en `editor/` |
| Componentes de React | Vitest + Testing Library | Estados visuales e interacción de cada componente | `npm test` en `editor/` |
| App completa (E2E) | Playwright (modo Electron) | Flujos de punta a punta: navegar, importar, grabar, exportar | `npm run test:e2e` en `editor/` |
| Backend | Vitest + Supertest | Endpoints contra una BD real levantada con Docker | `npm test` en `backend/` |

Las pruebas de punta a punta usan carpetas temporales (`SOUNDSGOOD_USER_DATA` y `SOUNDSGOOD_DOCUMENTS`), así que nunca tocan los proyectos reales.

Archivos de audio de prueba: `test-fixtures/` en la raíz, con audios cortos y de licencia libre (o generados) en cada formato soportado.

---

## Etapa 0 · Cimientos: conectar el motor con Electron

**Objetivo:** que la app de Electron cargue el addon, llame una función del motor y lo muestre en pantalla, con la infraestructura de pruebas lista.

| # | Paso | Prueba |
|---|---|---|
| 0.1 | ✅ Delay-load hook para que el addon cargue en `electron.exe` (`lib/win_delay_load_hook.cpp`) | ✅ `audio-engine/tests/addon/addon-load.test.mjs`: carga el addon en Node y en `electron.exe` |
| 0.2 | ✅ `audio-engine/scripts/cmake.mjs` encuentra el CMake de Visual Studio, configura y compila. `npm run build:engine` en `editor/` compila el addon y lo copia a `editor/resources/engine/` | ✅ Lo cubre 0.4 |
| 0.3 | ✅ `src/main/engine/` carga el addon; `ipcMain.handle` + preload (`contextBridge`) exponen `window.engine` con los tipos de `src/shared/engine.ts`. El motor expone `getVersion()` a través de la capa `api/` | ✅ Vitest: `engine-service.test.ts` (carga correcta, falta el `.node`, error al cargar) y `App.test.tsx` |
| 0.4 | ✅ Vitest (proyectos `main` y `renderer`) y Playwright en `editor/` | ✅ Playwright: `e2e/app.spec.ts` abre la app y ve la versión que regresa el motor |
| 0.5 | ✅ Catch2 v3.16.1 como submódulo y target `soundsgood-tests` con CTest. Se compila con `/utf-8` y un manifiesto UTF-8 para que los nombres de prueba en español funcionen | ✅ `tests/cpp/engine_api_tests.cpp` |
| 0.6 | ✅ El CLI solo se compila con `SOUNDSGOOD_BUILD_CLI=ON`; README del motor y del editor actualizados | ✅ Lo cubre 0.5 (el build sigue pasando) |
| 0.7 | ✅ GitHub Actions (`.github/workflows/pruebas.yml`) en `windows-latest`: compila y corre todas las pruebas en cada PR hacia `development` o `main` y al integrar en ellas (no corre si el cambio es solo documentación) | ✅ La propia corrida del workflow |

**Terminada cuando:** `npm run dev` abre la app mostrando un dato que viene de C++ y todas las pruebas pasan.

---

## Etapa 1 · Interfaz base y navegación (sin audio)

**Objetivo:** que la app se vea como los mockups, con navegación funcional y datos de ejemplo.

| # | Paso | Prueba |
|---|---|---|
| 1.1 | ✅ Tokens de diseño (`styles/tokens.css`) con medidas y colores tomados de los PNG de los mockups: fondo con manchas de color, borde iridiscente (`.iridescent`), radios, sombras y tipografías (Space Grotesk e Inter como paquetes de npm, funcionan sin internet). Por debajo de 1240 px el menú lateral se angosta | ✅ Revisión visual con capturas a 1280 y 1100 px contra los mockups |
| 1.2 | ✅ `components/ui/`: `Button`, `IconButton`, `Card`, `SearchInput`, `SegmentedControl` (radio group con flechas), `Toggle`, `Select`, `Modal` (fondo desenfocado, Escape, clic fuera, regresa el foco), `Waveform` y `DropZone` | ✅ `controls.test.tsx`, `Modal.test.tsx`, `Waveform.test.tsx` |
| 1.3 | ✅ `components/layout/`: `Sidebar`, `ProjectTabs` (cada pestaña conserva su color; al cerrar la activa pasa a la vecina) y `AppLayout` | ✅ `App.test.tsx` |
| 1.4 | ✅ React Router con `HashRouter`; rutas `/`, `/proyectos`, `/sonidos`, `/papelera`, `/cuenta` y `/proyecto/:projectId` | ✅ Playwright: recorre todo el menú lateral |
| 1.5 | ✅ Inicio, Mis proyectos (búsqueda, filtros, favoritos), Sonidos (biblioteca y tus audios, paginados), Papelera (restaurar, eliminar, vaciar con confirmación), Cuenta y configuración y la página vacía del proyecto. Los datos de ejemplo viven en `data/AppDataContext.tsx` con acciones en memoria que la etapa 2 reemplaza | ✅ `pages.test.tsx` (estados vacíos y con datos) y `format.test.ts` |
| 1.6 | ✅ Ventana de 1280 × 832 (mínimo 1100 × 720) sin barra de título: la franja superior se puede arrastrar y los botones de Windows van encima | ✅ Lo cubre Playwright (la app abre) |

**Terminada cuando:** se puede recorrer toda la app como en Figma, aunque nada sea real todavía.

---

## Etapa 2 · Proyectos en disco (TypeScript)

**Objetivo:** que crear, listar, renombrar, marcar como favorito, mandar a la papelera, restaurar y borrar proyectos funcione con archivos reales.

Cada proyecto es una carpeta `Nombre.sgproj/` dentro de la carpeta de guardado (por defecto `Documentos/SoundsGood`):
- `project.json`: la edición (pistas y clips). **Lo escribe el motor** a partir de la etapa 5.
- `meta.json`: nombre, favorito, fechas, duración y picos de la miniatura. Lo escribe TypeScript.
- `audio/`: grabaciones y copias de los audios importados.

| # | Paso | Prueba |
|---|---|---|
| 2.1 | ✅ `src/shared/projects.ts`: `ProjectMeta`, `TrashEntry`, `Settings`, canales de IPC y `daysUntilPurge` (la misma regla para la pantalla y la purga) | ✅ `typecheck` y `shared/projects.test.ts` |
| 2.2 | ✅ `src/main/projects/`: crear, listar, renombrar (la carpeta sigue al nombre, con nombres válidos en Windows y sin pisar otras) y favoritos. `meta.json` se escribe de forma atómica | ✅ `projects-service.test.ts` y `names.test.ts` con carpetas temporales |
| 2.3 | ✅ Mover a `.trash/` con fecha, restaurar, borrar para siempre, vaciar y purgar al arrancar lo que cumplió 30 días | ✅ `projects-service.test.ts` con reloj simulado |
| 2.4 | ✅ `src/main/settings/`: `settings.json` en la carpeta de datos de la app (valores inválidos se ignoran); "Cambiar" abre el diálogo nativo para elegir carpeta | ✅ `settings-service.test.ts` |
| 2.5 | ✅ El renderer usa un `DataBackend` (IPC en la app, memoria en las pruebas). Los cambios se ven al instante y, si guardar falla, se avisa y se vuelve a leer el disco. Mis proyectos tiene el menú "…" con Renombrar y Mover a la papelera | ✅ Playwright: crear → Inicio → papelera → restaurar, y que los cambios sigan al reabrir la app. Vitest: `persistence.test.tsx`, `data.test.tsx`, `Menu.test.tsx` |
| 2.6 | ✅ "Empezar un proyecto" y "+" crean el proyecto en disco y lo abren en una pestaña | ✅ Playwright |

---

## Etapa 3 · Importar y reproducir (motor)

**Objetivo:** arrastrar un audio a un proyecto, ver su forma de onda y reproducirlo con el transporte.

| # | Paso | Prueba |
|---|---|---|
| 3.1 | ✅ CMake dividido en `soundsgood-core` (modelo, C++ puro) y `soundsgood-audio` (audio y api). Modelo mínimo: fuentes, pistas y clips en samples | ✅ `project_model_tests.cpp` |
| 3.2 | ✅ `audio_decoder`: WAV, AIFF, FLAC, OGG y MP3 a 48 kHz (interpolador sinc con compensación de latencia; más de 2 canales se reducen a estéreo). **M4A no se puede**: el lector de Windows Media de JUCE solo acepta mp3/wma/wmv/asf | ✅ `audio_decoder_tests.cpp` con archivos generados en cada corrida. La de MP3 se salta hasta que exista `test-fixtures/sine-440hz-1s.mp3` |
| 3.3 | ✅ `waveform_peaks` | ✅ `waveform_peaks_tests.cpp` (seno, silencio, impulso, estéreo) |
| 3.4 | ✅ `playback_graph`, `timeline_renderer` y `graph_exchange` (publicación sin locks con hazard pointer: el hilo de audio nunca libera memoria) | ✅ `timeline_renderer_tests.cpp` (muestras exactas, por bloques) y `graph_exchange_tests.cpp` (incluye prueba de concurrencia) |
| 3.5 | ✅ `transport` y `device_service`. Si no hay tarjeta de sonido (o con `SOUNDSGOOD_AUDIO_DEVICE=virtual`) usa una salida virtual que avanza al ritmo del tiempo real | ✅ `transport_tests.cpp` (bloques simulados, seek, fin, salida virtual) |
| 3.6 | ✅ Addon: `openProject`, `importFile` y `getPeaks` (con `AsyncWorker`), `setActiveProject`, `play`/`pause`/`seek` y `onTransport` (`ThreadSafeFunction`, ~30 Hz). Importar copia el archivo a `audio/` del proyecto y guarda la duración en `meta.json` | ✅ `engine-scenario.test.mjs` en Node y `electron.exe`; Vitest: `engine-controller.test.ts` |
| 3.7 | ✅ Arrastrar audios o "Elige un sonido" (diálogo del sistema hasta que llegue el modal de la etapa 5), pistas con forma de onda en canvas, regla, cursor, clic para mover el cursor, barra de transporte y Espacio para reproducir | ✅ Vitest: `editor.test.tsx` y `timeline.test.ts`. Playwright: importar → aparece el clip → play mueve el tiempo |

---

> Desde la etapa 6 las pistas, clips y silencios se guardan en `project.json` y se vuelven a abrir tal cual. El historial de deshacer/rehacer no se guarda: empieza limpio al abrir.

---

## Etapa 4 · Edición

**Objetivo:** varias pistas, mover, cortar, borrar y silenciar, con deshacer y rehacer.

**Implementada y validada en `etapa4` (2026-11-29).** Modelo, comandos,
publicación del graph, API e interfaz de edición conectados.

Validación: 53 pruebas C++ pasaron (la prueba MP3 preexistente se omitió por falta
de fixture), 5 pruebas del addon en Node/Electron, 173 pruebas del editor y 8
pruebas E2E en Electron. TypeScript, ESLint y build del editor también pasan.
La primera compilación local requirió instalar las herramientas C++ de Visual
Studio; se compiló con MSVC y paralelismo limitado a dos procesos.

El historial pertenece a cada proyecto y guarda solo metadatos (sin duplicar
buffers de audio). Importar un archivo inicia un historial nuevo para evitar
restaurar estados que pierdan fuentes recién importadas. Las ediciones siguen
en memoria hasta la persistencia de la etapa 6.


| # | Paso | Prueba |
|---|---|---|
| 4.1 | ✅ Modelo `project` / `track` / `clip` en `core/` | Catch2: invariantes (sin clips con duración negativa ni ids repetidos) |
| 4.2 | ✅ `command_history` + comandos: agregar o borrar pista y clip, mover clip, cortar y silenciar pista | Catch2: para cada comando, `apply` + `revert` deja el proyecto igual que antes; deshacer/rehacer en cadena |
| 4.3 | ✅ Compilar el graph después de cada comando y publicarlo al hilo de audio sin locks | Catch2: render tras cortar = render original; render con pista silenciada = solo las demás |
| 4.4 | ✅ API: `execute`, `undo`, `redo` regresando el `ProjectState` | `node:test`: secuencia de comandos desde JS |
| 4.5 | ✅ UI: seleccionar clip, arrastrar entre pistas, herramienta Cortar en el cursor, silenciar, deshacer/rehacer (botones y Ctrl+Z / Ctrl+Y), zoom y scroll horizontal | Vitest: conversión píxeles ↔ tiempo según el zoom. Playwright: cortar → hay dos clips → deshacer → uno |

---

## Etapa 5 · Grabación y vista previa

**Objetivo:** el flujo Grabar audio → Grabando → ¿Suena bien? → Usar / descartar, y la vista previa en Elegir sonidos.

**Implementada en la rama `feat/etapa-5` (2026-11-29).**

Validación: 73 pruebas C++ (20 nuevas; la de MP3 se sigue omitiendo por falta de fixture), 5 del addon en Node y `electron.exe` (el escenario ahora también graba, escucha, usa y descarta tomas), 196 del editor y 11 E2E en Electron (3 nuevas, corridas dos veces seguidas). TypeScript y ESLint pasan. De paso se corrigió una carrera de la etapa 4: un Ctrl+Y justo después de Ctrl+Z se ignoraba mientras se volvía a leer la lista de proyectos (la prueba E2E de edición fallaba de forma intermitente).

Detalles de cómo quedó:

- El micrófono se abre con su propio `AudioDeviceManager` (`devices/input_service`) solo mientras se graba, para que Windows no lo marque en uso todo el tiempo. La salida pasa por `output_mixer`, que suma el transporte del proyecto y la vista previa sin locks.
- Las tomas se graban en WAV de 32 bits flotante, a la frecuencia del micrófono, en una carpeta temporal por sesión del motor (`%TEMP%/SoundsGood/tomas-<uuid>`). Al usarla se decodifica a 48 kHz y se mueve a `audio/Grabación.wav` (`Grabación (2).wav`, …). Las que no se usan se borran al cerrar el motor.
- Cerrar el modal a medias descarta la grabación o la toma. Mientras se graba o se revisa, un clic fuera del modal no lo cierra (Escape sí).
- "Elige un sonido" ahora abre "Elegir sonidos". La biblioteca son 8 sonidos de ejemplo que se generan con código en la carpeta de datos de la app (`sonidos-de-ejemplo/`), sin archivos de terceros. "Tus audios" queda vacío hasta la etapa 9. El diálogo del sistema sigue disponible con "Abrir desde tu computadora…".
- **Entrada simulada:** `SOUNDSGOOD_AUDIO_INPUT=simulated` graba un tono de 440 Hz (con el volumen subiendo y bajando) en lugar del micrófono. La usan las pruebas E2E.

| # | Paso | Prueba |
|---|---|---|
| 5.1 | ✅ `recording/recorder`: entrada → FIFO (`AudioFormatWriter::ThreadedWriter`) → WAV en disco en un hilo aparte; nivel RMS atómico. `devices/input_service` abre el micrófono o la entrada simulada | ✅ `recorder_tests.cpp`: el WAV contiene exactamente las muestras (bloques irregulares, mono → estéreo), RMS de un seno = A/√2, bloques fuera de start/stop se ignoran, FIFO llena cuenta lo perdido, la entrada simulada graba 440 Hz al ritmo del tiempo real |
| 5.2 | ✅ Tomas temporales: `stopRecording` → toma; `commitTake` la mueve a `audio/` y agrega una pista; `discardTake` la borra | ✅ `takes_tests.cpp` (Catch2) y `engine-scenario.test.mjs` (`node:test`, en Node y `electron.exe`) |
| 5.3 | ✅ `playback/preview_player`: reproducir un archivo o una toma, independiente del transporte del proyecto | ✅ `preview_player_tests.cpp`: posición, fin de reproducción, seek, mono en dos canales y que no mueve el transporte |
| 5.4 | ✅ UI: los tres modales (`components/recording/RecordDialog`); el anillo que reacciona al nivel (`LevelRing`) y el cronómetro; "Elegir sonidos" (`components/sounds/ChooseSoundsDialog`) con ▶ de vista previa y selección múltiple, con sonidos locales de ejemplo | ✅ Vitest: `recording.test.tsx` (transiciones entre estados, descartar al cerrar, sin micrófono; vista previa, selección, búsqueda) y `example-sounds.test.ts`. Playwright: grabar → usar, grabar → descartar y elegir sonidos, con el motor en modo de entrada simulada |

---

## Etapa 6 · Guardar, abrir y pestañas

**Objetivo:** los proyectos se guardan y se vuelven a abrir tal cual, y se puede trabajar con varios abiertos.

**Implementada en la rama `feat/etapa-6` (2026-11-29).**

Validación: 88 pruebas C++ (15 nuevas; la de MP3 se sigue omitiendo), 5 del addon en Node y `electron.exe` (el escenario ahora guarda, cierra y vuelve a abrir), 215 del editor y 15 E2E en Electron (4 nuevas, corridas dos veces seguidas). TypeScript y ESLint pasan.

Cómo quedó:

- **Formato** (`core/serialization/project_serializer`): `project.json` con `"format": "soundsgood-project"`, `"version": 1`, la frecuencia, el contador de ids y las fuentes y pistas con posiciones enteras en samples. Se escribe a un archivo temporal y luego se reemplaza, así que un fallo a la mitad no deja el archivo roto. Un archivo de una versión más nueva pide actualizar la app.
- **Abrir** lee `project.json` y decodifica el audio en un hilo de trabajo (`openProject` ahora regresa una Promise). Si falta un archivo de `audio/`, el proyecto abre igual, sus clips quedan en silencio y la página lo avisa.
- **Cuándo se guarda:** con el autoguardado activado (Configuración), cada 5 s si hay cambios y al salir de la página del proyecto. Siempre, sin importar el autoguardado: con Ctrl+S, al cerrar la pestaña, al mandar el proyecto a la papelera y al cerrar la app. El encabezado muestra "Guardado" o "Cambios sin guardar".
- **Carpeta:** cada vez que se guarda, el editor le pasa al motor la carpeta actual, así que renombrar un proyecto abierto no rompe nada.
- **Miniatura:** al guardar se calculan 60 picos de la mezcla (sin las pistas silenciadas) y se guardan en `meta.json` junto con la duración. Mis proyectos los dibuja; un proyecto vacío se ve como una línea plana.
- **Pestañas:** cerrar una pestaña guarda y libera el proyecto del motor. Cada proyecto recuerda dónde quedó su cursor y su zoom; al cambiar de pestaña se pausa lo que sonaba.

| # | Paso | Prueba |
|---|---|---|
| 6.1 | ✅ `project_serializer`: proyecto ↔ `project.json` con número de versión del formato | ✅ `project_serializer_tests.cpp`: ida y vuelta (mismo proyecto y mismo texto), ids nuevos sin repetir, posiciones de más de 32 bits, JSON inválido, otro formato, versión nueva y proyectos incoherentes dan errores claros |
| 6.2 | ✅ API `openProject` / `saveProject` / `closeProject` / `setActiveProject` (más `listOpenProjects` y `getMixPeaks`) | ✅ `project_persistence_tests.cpp` y `engine-scenario.test.mjs` (`node:test`): abrir, editar, guardar, cerrar, reabrir; audio faltante; `project.json` dañado |
| 6.3 | ✅ Autoguardado cada pocos segundos (según la configuración) y al cerrar una pestaña | ✅ Vitest con temporizadores simulados (`saving.test.tsx`) y `engine-controller.test.ts` |
| 6.4 | ✅ `meta.json` actualizado con duración y picos de la mezcla para las miniaturas de Inicio y Mis proyectos | ✅ Playwright: editar → volver a Inicio → la duración se actualiza y `meta.json` tiene los picos. Catch2: los picos siguen al audio y a las pistas silenciadas |
| 6.5 | ✅ Pestañas: cada una con su proyecto y su color; solo suena la activa | ✅ Playwright: dos proyectos abiertos, cambiar de pestaña conserva el clip y el cursor de cada uno y el anterior deja de sonar. Vitest: el zoom de cada pestaña |

---

## Etapa 7 · Herramientas de clip

**Objetivo:** Volumen, Desvanecer, Velocidad, eco y reverberación por clip.

**Implementada en `etapa7`, validada localmente.** Las cuatro herramientas tienen
comandos reversibles, paneles, guardado y procesamiento real. Velocidad y efectos
se calculan en trabajadores; el callback reproduce el resultado inmutable.
La integración a `development` queda para un PR con CI y revisión del motor/formato.
Detalles en [herramientas-etapa-7.md](herramientas-etapa-7.md).

| # | Paso | Prueba |
|---|---|---|
| 7.1 | ✅ Barra de íconos como en el mockup "Proyecto en curso" y un panel flotante por herramienta (los paneles no están en los mockups; usan el estilo de la app) | ✅ Vitest: `editor.test.tsx` (una herramienta a la vez, solo con clip, Escape, X). Playwright: `herramientas` |
| 7.2 | `clip_processor`: ganancia en dB | Catch2: +6 dB ≈ ×2 de amplitud, con tolerancia |
| 7.3 | Fades de entrada y salida (lineal y curva) | Catch2: valores de las muestras en el inicio, la mitad y el final del fade |
| 7.4 | Velocidad 0.5×–2× sin cambiar el tono, con SoundTouch (D3) | Catch2: a 2× la duración es la mitad, la posición en la línea de tiempo se mantiene y la frecuencia de un seno no cambia |
| 7.5 | Comandos de edición para cada herramienta (con deshacer) y su UI | `node:test` + Playwright por herramienta |
| 7.6 | Eco y reverberación por clip (D4) | Catch2: impulso, cola, bypass y corte; addon y Playwright: deshacer y guardar |

---

## Etapa 8 · Exportar

**Objetivo:** la pantalla "Compartir tu audio" genera un archivo real.

**Implementada en la rama `feat/etapa-8` (2026-11-30).**

Validación: 114 pruebas C++ (7 nuevas de exportación; la de MP3 se sigue omitiendo), 5 del addon en Node y `electron.exe` (el escenario ahora estima, exporta, rechaza una segunda exportación a la vez y cancela), 266 del editor y 17 E2E en Electron (1 nueva, corridas dos veces seguidas). TypeScript y ESLint pasan.

Cómo quedó:

- **Niveles:** OGG Vorbis a 128, 192 y 256 kbps (calidad nominal). WAV a 16 bits, 24 bits y 32 bits flotante. FLAC a 16 bits, 24 bits y 24 bits con compresión máxima (FLAC no admite más de 24 bits: Máxima da el mismo audio en un archivo más chico). Todo a 48 kHz estéreo, la frecuencia del proyecto.
- **Motor** (`audio/export/exporter`): renderiza la mezcla con `render_block` en un hilo de trabajo y la escribe primero como `<archivo>.part`; solo al terminar la renombra, así que fallar o cancelar no deja nada a medias ni toca un archivo que ya existía. Avisa el avance (como mucho ~100 veces) y revisa la cancelación en cada bloque. Solo hay una exportación a la vez.
- **Tamaño aproximado:** WAV se calcula exacto. FLAC y OGG se codifican en memoria: completos si la mezcla dura hasta 20 s; si es más larga, 32 tramos de 0.5 s repartidos a lo largo del proyecto, y se escala. Las tarjetas y el resumen lo muestran en unidades de 1000 (como el mockup).
- **Nombre y carpeta:** el nombre se limpia para Windows (sin `<>:"/\|?*`, sin nombres reservados) y nunca pisa un archivo: si ya existe, `Nombre (2).wav`. La carpeta por defecto es la de guardado de los proyectos; "Cambiar" abre el diálogo del sistema y crea la carpeta si falta. Al terminar, "Mostrar en la carpeta" abre el Explorador con el archivo seleccionado.
- **Lo que se exporta** es lo que se oye en ese momento (incluye cambios sin guardar); antes de exportar se esperan las ediciones pendientes.
- **Pantalla:** ruta `/proyecto/:id/exportar`, desde el botón Exportar del proyecto (activo cuando hay pistas). La pestaña del proyecto sigue activa.

| # | Paso | Prueba |
|---|---|---|
| 8.1 | ✅ `exporter`: render offline de la mezcla en un hilo de trabajo, con progreso y cancelación | ✅ `exporter_tests.cpp`: WAV 32 bits flotante idéntico al render; WAV y FLAC de 16/24 bits dentro de la cuantización y FLAC igual al WAV de la misma profundidad; OGG con la misma duración (±10 ms) y energía (±10 %); el avance sube hasta 1; cancelar no deja archivo ni `.part` ni toca uno que ya existía |
| 8.2 | ✅ Formatos WAV (16/24 bits y 32 flotante), FLAC y OGG Vorbis con los tres niveles del mockup | ✅ `exporter_tests.cpp`: cada formato y nivel da un archivo válido a 48 kHz estéreo con su profundidad; más calidad en OGG = archivo más grande |
| 8.3 | ✅ Estimación de tamaño | ✅ `exporter_tests.cpp`: WAV exacto (±100 bytes); FLAC y OGG cortos ±2 %; una mezcla de 60 s con partes distintas ±20 % |
| 8.4 | ✅ UI: niveles de calidad, nombre del archivo, carpeta (diálogo nativo), formato, resumen y "Exportar ahora" con barra de progreso y Cancelar | ✅ Vitest: `export.test.tsx` (resumen, tamaños por formato, enviar la configuración, avance, cancelar, error, proyecto vacío), `export-files.test.ts`, `export.test.ts` y `engine-controller.test.ts`. `node:test`: `engine-scenario.test.mjs`. Playwright: exportar a WAV, FLAC y OGG con el motor real y revisar los archivos, sin pisar uno existente |

---

## Etapa 9 · Backend local con Docker

**Objetivo:** cuentas de usuario, Biblioteca de sonidos y "Tus audios" (sin publicar y publicados), corriendo en local.

**Implementada en la rama `feat/etapa-9` (2026-11-30).**

Validación: 79 pruebas del backend (Vitest contra PostgreSQL y MinIO de Docker), 305 del editor (39 nuevas) y 18 E2E en Electron (1 nueva y "Elegir sonidos" rehecha). La prueba E2E de la cuenta también se corrió contra el backend real de Docker. TypeScript, ESLint y Prettier pasan.

Cómo quedó:

- **Biblioteca desde Freesound** (decidido el 2026-11-30): la API de Freesound con la clave de la app (gratis). Se usa la vista previa OGG de alta calidad (~192 kbps, el sonido completo); el archivo original pediría que cada usuario conecte su cuenta de Freesound (OAuth2). Solo se muestran sonidos CC0 y CC BY, de hasta 10 minutos. El backend hace de intermediario: la clave vive en `backend/.env` y nunca llega a la app; las respuestas se guardan 15 minutos en memoria y cada vista previa se guarda en MinIO la primera vez que alguien la pide. Sin clave, la Biblioteca responde 503 con un mensaje claro y lo demás funciona.
- **Categorías:** En tendencia (lo más bajado del último año), Música de fondo (búsqueda "background music", 30 s a 10 min) y Efectos (lo más bajado de menos de 10 s). La búsqueda de la pantalla pregunta a Freesound (350 ms después de dejar de escribir).
- **Stack** (D1): `backend/` con Fastify 5 y TypeScript, que Node 24 corre directo sin compilar. PostgreSQL 18 y MinIO en `docker-compose.yml`. Las imágenes oficiales de MinIO ya no están en Docker Hub (2025), así que se usa la de Chainguard (`cgr.dev/chainguard/minio`), gratuita y al día. PostgreSQL queda en el puerto 5433 para no chocar con uno instalado.
- **Cuentas:** registro e inicio de sesión con correo y contraseña (scrypt). La sesión es un token opaco que dura 30 días; en la base solo se guarda su hash. En la app, el proceso principal guarda la sesión cifrada con `safeStorage` (`userData/sesion.json`). Si el servidor dice que ya no sirve, la cierra y avisa a la ventana.
- **Tus audios:** subir (WAV, FLAC, OGG, MP3 o AIFF, hasta 100 MB; la duración se lee del archivo y lo que no es audio se rechaza), publicar y dejar de publicar, y eliminar con confirmación. Se sube con "Elegir archivo" o arrastrando a la zona. "Publicar" por ahora solo los separa en la pantalla (como en el mockup); qué ven otras personas se define con "compartir".
- **Audios en la app:** el motor lee archivos, así que el proceso principal baja cada audio una vez a `userData/sonidos-descargados/<fuente>-<id>/<título>.<ext>`. Así la pista importada se llama como el sonido. Los sonidos de ejemplo generados con código (etapa 5) se quitaron.
- **Pantallas:** Sonidos y Elegir sonidos con datos reales (cargando, error con "Reintentar", sin sesión). Mi cuenta para iniciar sesión, crear cuenta, cambiar el nombre y cerrar sesión, con los controles de la app porque no hay mockup (D5). La barra lateral muestra la cuenta o "Iniciar sesión", que abre Mi cuenta. El menú "…" de un sonido de la Biblioteca abre su página en Freesound para dar crédito.
- **Sin backend** la app abre igual: los proyectos son locales, y Sonidos y Mi cuenta dicen que no hay conexión.

| # | Paso | Prueba |
|---|---|---|
| 9.1 | ✅ `backend/` (Fastify + TypeScript) con `docker-compose.yml`: API, PostgreSQL y MinIO (D1) | ✅ CI (job Backend, Linux): `docker compose up --wait` y `curl /health` dentro de Docker; `health.test.ts` |
| 9.2 | ✅ Esquema y migraciones SQL propias (`src/db/migrations`): usuarios, sesiones y Tus audios | ✅ `migrations.test.ts` contra una base nueva de Docker: aplica todas en orden, la segunda vez nada, dos a la vez no chocan, correo único sin importar mayúsculas, borrado en cascada y límites |
| 9.3 | ✅ Autenticación: registro, inicio y cierre de sesión, tokens | ✅ `auth.test.ts` (con `app.inject` de Fastify en lugar de Supertest, que hace lo mismo sin abrir un puerto): registro, login, credenciales inválidas (el mismo 401 para correo desconocido), ruta protegida sin token, token vencido, cerrar sesión, cambiar el nombre |
| 9.4 | ✅ Biblioteca: categorías y búsqueda sobre Freesound, y descarga de la vista previa (sin semilla propia) | ✅ `library.test.ts` con Freesound simulado: listar (filtra licencias y duración), parámetros que se mandan, caché, buscar con páginas, descargar una vez y servir del bucket, licencias no libres, sin clave, 429/401/500 y sin conexión |
| 9.5 | ✅ Tus audios: subir, listar, publicar y despublicar, renombrar, bajar, borrar | ✅ `user-sounds.test.ts` con WAV generado y un OGG de fixture: duración, bytes iguales al bajar, solo los propios, formatos inválidos, sin archivo, límite de tamaño |
| 9.6 | Compartir proyectos (alcance a definir) | Pendiente: falta decidir qué significa compartir (¿enlace?, ¿con otra cuenta?, ¿solo lectura?) |
| 9.7 | ✅ Cliente en el editor: Mi cuenta (inicio de sesión, sin mockup), Sonidos y Elegir sonidos con datos reales | ✅ Vitest: `account.test.ts` (cliente HTTP, sesión cifrada, caché de audios, sesión vencida) y `sounds.test.tsx` (Biblioteca, búsqueda, vista previa, Tus audios, subir, publicar, eliminar, Mi cuenta, Elegir sonidos). Playwright: crear cuenta, subir, publicar y reabrir con sesión, y elegir sonidos de la Biblioteca, contra un servidor falso con el mismo contrato (el CI de Windows no corre los contenedores de Linux). Con `SOUNDSGOOD_E2E_API_URL` la prueba de la cuenta corre contra el backend de Docker |

---

## Etapa 10 · Configuración

**Objetivo:** completar "Cuenta y configuración".

**Implementada en la rama `feat/etapa-10` (2026-11-30), sobre la etapa 9.**

Validación: 118 pruebas C++ (4 nuevas de dispositivos; la de MP3 se sigue omitiendo), 5 del addon en Node y `electron.exe` (el escenario ahora lista dispositivos y prueba los errores), 346 del editor (41 nuevas) y 20 E2E en Electron (2 nuevas). TypeScript, ESLint y Prettier pasan.

Cómo quedó:

- **Dispositivos** (`audio/devices/device_catalog`): el motor busca las salidas y micrófonos del primer tipo de dispositivo de JUCE que tenga alguno (en Windows, "Windows Audio", el mismo que se abre por defecto). Elegir una salida la vuelve a abrir al momento; el micrófono se usa en la siguiente grabación (no se puede cambiar mientras se graba). Vacío = el predeterminado de Windows. Un nombre que no existe da un error claro ("No se encontró la salida de audio "…". Puede que se haya desconectado.") y no cambia nada. La elección se guarda en `settings.json` (`outputDevice`, `inputDevice`); al arrancar se vuelve a pedir y, si ya no está conectado, se usa el predeterminado sin borrar la elección (Configuración lo avisa). "Buscar de nuevo" vuelve a preguntar por los dispositivos.
- **Tema oscuro** (D5): no hay diseño, así que es una paleta oscura propia con la misma idea (fondo con manchas de color más tenues, borde iridiscente) y los botones "tinta" invertidos. Los colores fijos de los CSS pasaron a tokens (`--color-surface`, `--color-tint`, …) que en el tema claro dan exactamente los mismos colores; el oscuro solo cambia los tokens (`:root[data-theme='dark']` en `styles/tokens.css`). Automático sigue a Windows y cambia en vivo. El proceso principal usa `nativeTheme.themeSource` para que los botones de la ventana y el fondo antes de cargar sigan el tema. La forma de onda del editor toma su color del tema.
- **Idioma** (D6: español e inglés): diccionarios planos en `renderer/src/i18n` (`es.ts` es el original; TypeScript revisa que `en.ts` tenga las mismas claves). `useT()` da los textos; las claves `.one` / `.other` son plurales (`Intl.PluralRules`). Fechas y tiempos relativos también se traducen. Los títulos de los diálogos del sistema que abre el proceso principal también. **No se traducen:** los mensajes de error que vienen del motor, del proceso principal y del backend (siguen en español), los nombres que ya se guardaron (p. ej. "Proyecto sin título", "Pista 2") y los datos (títulos de sonidos, categorías).
- **Atajos del teclado:** solo la lista (sin personalizar). `lib/shortcuts.ts` es la única tabla: el editor la usa para reconocer Espacio, Ctrl+Z, Ctrl+Y / Ctrl+Mayús+Z, Ctrl+S y Esc, y Configuración la muestra con las teclas traducidas.
- **Consejos al pasar el cursor:** `components/ui/Tooltip` explica cada herramienta en palabras sencillas al pasar el mouse (400 ms) o al llegar con el teclado; Esc lo cierra. Están en las herramientas del clip, deshacer, rehacer, exportar, reproducir, silenciar, grabar y elegir un sonido. Desactivados, no aparece ninguno; los botones de solo ícono conservan su nombre nativo.
- `SettingsPage` quedó como contenedor; cada sección vive en `components/settings/`.

| # | Paso | Prueba |
|---|---|---|
| 10.1 | ✅ Audio y micrófono: listar y elegir dispositivos de entrada y salida (motor) | ✅ `device_catalog_tests.cpp` (forma de la lista, nombre inexistente, predeterminado, no cambiar mientras se graba) y `engine-scenario.test.mjs` (`node:test`, en Node y `electron.exe`): `listDevices` regresa una lista válida; elegir un dispositivo inexistente da un error claro. Vitest: `devices.test.ts`, `settings.test.tsx` y `settings-service.test.ts`. Playwright: la sección lista los dispositivos |
| 10.2 | ✅ Apariencia Claro / Oscuro / Automático (paleta oscura propia) | ✅ Vitest: `settings.test.tsx` (en Automático el tema sigue la preferencia del sistema, también cuando cambia; Claro y Oscuro no dependen de ella) y `appearance.test.ts`. Playwright: el fondo cambia y el tema sigue al reabrir |
| 10.3 | ✅ Idioma: español e inglés (D6) | ✅ Vitest: `settings.test.tsx` (cambiar idioma cambia los textos de toda la app y se guarda) e `i18n.test.ts` (mismas claves y variables en los dos idiomas, plurales, fechas en inglés). Playwright: la app reabre en inglés |
| 10.4 | ✅ Atajos de teclado (solo la lista) | ✅ Vitest: `shortcuts.test.ts` (qué teclas son cada atajo) y `settings.test.tsx` (la lista) |
| 10.5 | ✅ Consejos al pasar el cursor | ✅ Vitest: `settings.test.tsx` (se muestran con el mouse y con el teclado, Esc los cierra, y no aparecen si están desactivados) |

---

## Etapa 11 · Empaquetado

**Objetivo:** un instalador de Windows que funcione en una máquina limpia.

| # | Paso | Prueba |
|---|---|---|
| 11.1 | electron-builder: incluir el `.node` fuera del asar (`asarUnpack`) y las DLL que necesite | Playwright contra la app empaquetada (prueba de humo) |
| 11.2 | Instalador `npm run build:win` | Instalar en una máquina o VM sin Visual Studio y correr la prueba de humo |

---

## Decisiones

| # | Tema | Estado |
|---|---|---|
| D1 | Stack del backend: Node + TypeScript (Fastify), PostgreSQL y MinIO (almacenamiento compatible con S3), todo en `docker-compose`. Usar TypeScript permite compartir tipos con el editor (`backend/src/contract.ts`). MinIO con la imagen de Chainguard, porque la oficial salió de Docker Hub. La Biblioteca viene de la API de Freesound | ✅ Decidido |
| D2 | Tipografías: Space Grotesk (títulos) e Inter (texto). Colores, medidas y tamaños se sacaron de los PNG de los mockups (`styles/tokens.css`) | ✅ Decidido; ajustar si Figma tiene valores distintos |
| D3 | Velocidad sin cambiar el tono con SoundTouch (LGPL, enlazada como DLL), procesando el clip en segundo plano cuando cambia la velocidad | ✅ Decidido |
| D4 | Lista de efectos y si se aplican por clip o por pista | Decidido: eco y reverberación por clip |
| D5 | Pantallas sin diseño: paneles de herramientas, inicio de sesión, tema oscuro, filtro, pestañas Audio y micrófono / Mi cuenta / Atajos. (El menú "…" y el diálogo de renombrar ya se hicieron con el estilo de la app en la etapa 2) | Tema oscuro, Audio y micrófono y Atajos se hicieron en la etapa 10 con el estilo de la app (paleta oscura propia); ajustar cuando haya diseño |
| D6 | Idiomas que se soportan además de español | ✅ Decidido: español (México) e inglés |
| D7 | Licencia del proyecto: JUCE 9 es AGPLv3 o comercial. Si se distribuye la app con la licencia AGPL, el código de Sounds Good tiene que publicarse bajo AGPLv3 | Tenerlo en cuenta si la app se distribuye |
