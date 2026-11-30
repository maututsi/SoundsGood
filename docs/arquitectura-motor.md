# Arquitectura del motor de audio (propuesta)

Propuesta de cómo organizar el código C++ de `audio-engine/` para cubrir lo que piden los mockups de `mockups/`. El orden de trabajo y las pruebas de cada paso están en [`plan.md`](plan.md).

Decisiones tomadas:
- Este semestre solo se desarrolla la app de Electron; el CLI del motor queda fuera.
- Se exporta a formatos sencillos: WAV, FLAC y OGG.
- Habrá un backend (corriendo en local con Docker) para cuentas, biblioteca y audios publicados. El motor no habla con él.

## 1. Qué le toca al motor y qué no

El motor en C++ se encarga **solo del audio**. Lo demás vive en TypeScript: listas de proyectos, favoritos, papelera y configuración general en el proceso principal de Electron; cuentas, biblioteca de sonidos y audios publicados en el backend.

| Pantalla | Qué necesita del motor |
|---|---|
| Proyecto nuevo / Proyecto en curso | Importar audios (arrastrar o "Elige un sonido"), pistas con clips, línea de tiempo, cursor de reproducción, silenciar pista, reproducir/pausar/adelantar/retroceder, tiempo `0:39 / 4:21`, deshacer/rehacer |
| Herramientas (Cortar, Volumen, Desvanecer, Efectos, Velocidad) | Comandos de edición sobre el clip seleccionado y su procesamiento en tiempo real |
| Grabar audio / Grabando | Grabar del micrófono a disco, nivel de entrada en vivo (el anillo que vibra), tiempo transcurrido |
| ¿Suena bien? | Reproductor de vista previa de la toma con barra de posición; "Usar" la agrega como pista nueva y "descartar" la borra |
| Elegir sonidos / Sonidos | Vista previa de un archivo (botón ▶ de cada audio) |
| Inicio / Mis proyectos | Duración del proyecto y forma de onda en miniatura (picos) |
| Compartir tu audio (Exportar) | Mezcla final a archivo (formato y kbps), tamaño estimado y progreso |
| Configuración → Audio y micrófono | Listar y elegir dispositivos de entrada/salida |
| Papelera, Favoritos | **Nada.** TypeScript y sistema de archivos |
| Mi cuenta, Compartidos, Biblioteca, publicar | **Nada.** Backend |

## 2. Capas

```
┌────────────────────────────────────────────────────────────┐
│ Renderer (React)                                           │
│   window.engine.*  ← expuesto por el preload (contextBridge)│
└───────────────▲────────────────────────────────────────────┘
                │ IPC (invoke / eventos)
┌───────────────┴────────────────────────────────────────────┐
│ Proceso principal de Electron (TypeScript)                 │
│   engine-service.ts: carga soundsgood-addon.node           │
└───────────────▲────────────────────────────────────────────┘
                │ N-API
┌───────────────┴────────────────────────────────────────────┐
│ addon/      Traducción JS ↔ C++ (sin lógica)               │
├────────────────────────────────────────────────────────────┤
│ api/        engine_api: la fachada pública del motor       │
├──────────────────────────────┬─────────────────────────────┤
│ core/ (solo juce_core)       │ audio/ (módulos de audio)   │
│   model: proyecto, pistas,   │   dispositivos, transporte, │
│   clips                      │   mezclador, grabación,     │
│   commands: edición +        │   DSP, exportación, picos,  │
│   deshacer/rehacer           │   caché de archivos         │
│   serialization: .sgproj     │                             │
└──────────────────────────────┴─────────────────────────────┘
```

Reglas:
- **`core/` no sabe que existe una tarjeta de sonido.** Es un modelo de datos puro que se prueba con tests unitarios sin hardware.
- **`addon/` no tiene lógica.** Solo convierte tipos y llama a `api/`. Así las pruebas en C++ ejercitan lo mismo que usa la app.
- **Todo lo de audio se puede renderizar sin tarjeta de sonido.** El mismo `timeline_renderer` sirve para reproducir, para exportar y para las pruebas, que comparan muestras de señales conocidas.
- **El motor es la fuente de verdad del proyecto.** La UI manda comandos y recibe el estado nuevo (flujo en un solo sentido, parecido a Redux). Así deshacer y rehacer viven en un solo lugar.

## 3. Estructura de carpetas

```
audio-engine/
├── CMakeLists.txt
├── external/JUCE/
├── lib/
│   ├── node-napi.def
│   └── win_delay_load_hook.cpp    (ver sección 7)
├── scripts/
│   └── cmake.mjs                   configura y compila con el CMake de Visual Studio
├── src/
│   ├── core/
│   │   ├── model/
│   │   │   ├── ids.h               ids fuertes: project_id, track_id, clip_id, source_id
│   │   │   ├── project.h/.cpp      nombre, sample rate, pistas, fuentes
│   │   │   ├── track.h/.cpp        nombre, mute, lista de clips
│   │   │   ├── clip.h/.cpp         fuente, inicio en la línea de tiempo, recorte
│   │   │   │                       de la fuente, ganancia, fades, velocidad, efectos
│   │   │   └── effect_settings.h   tipos de efecto y sus parámetros
│   │   ├── commands/
│   │   │   ├── command.h           interfaz: apply(project&), revert(project&)
│   │   │   ├── command_history.h/.cpp   pilas de deshacer/rehacer
│   │   │   ├── add_track.cpp, remove_track.cpp, set_track_mute.cpp
│   │   │   ├── add_clip.cpp, move_clip.cpp, remove_clip.cpp
│   │   │   ├── split_clip.cpp      "Cortar"
│   │   │   ├── set_clip_gain.cpp   "Volumen"
│   │   │   ├── set_clip_fades.cpp  "Desvanecer"
│   │   │   ├── set_clip_speed.cpp  "Velocidad"
│   │   │   └── set_clip_effects.cpp "Efectos"
│   │   └── serialization/
│   │       └── project_serializer.h/.cpp   project ↔ JSON (juce::JSON)
│   ├── audio/
│   │   ├── audio_engine.h/.cpp     dueño de todo lo de abajo
│   │   ├── devices/
│   │   │   └── device_service.h/.cpp       envuelve juce::AudioDeviceManager
│   │   ├── sources/
│   │   │   └── audio_decoder.h/.cpp        decodifica archivos a juce::AudioBuffer<float>
│   │   │                                   y remuestrea al sample rate del proyecto
│   │   ├── playback/
│   │   │   ├── playback_graph.h/.cpp       versión "compilada" e inmutable del proyecto
│   │   │   ├── timeline_renderer.h/.cpp    mezcla el graph en un bloque de audio
│   │   │   ├── transport.h/.cpp            play/pausa/seek, posición atómica
│   │   │   └── preview_player.h/.cpp       vista previa de tomas y sonidos sueltos
│   │   ├── dsp/
│   │   │   ├── clip_processor.h/.cpp       ganancia + fades + velocidad + efectos
│   │   │   └── effects/                    reverb, eco, compresor, ecualizador... (juce::dsp)
│   │   ├── recording/
│   │   │   └── recorder.h/.cpp             entrada → FIFO → disco (WAV), nivel RMS
│   │   ├── export/
│   │   │   └── exporter.h/.cpp             render offline + escritura del archivo
│   │   └── analysis/
│   │       └── waveform_peaks.h/.cpp       picos min/máx para dibujar ondas
│   ├── api/
│   │   ├── engine_api.h/.cpp       fachada pública con tipos simples
│   │   └── events.h                posición, nivel de entrada, progreso de exportación
│   ├── addon/
│   │   └── addon.cpp               bindings de N-API
│   └── cli/
│       └── main.cpp                (fuera de alcance este semestre)
└── tests/
    ├── cpp/                        pruebas de C++ (Catch2 + CTest)
    │   ├── engine_api_tests.cpp
    │   ├── model_tests.cpp
    │   ├── commands_tests.cpp      p. ej. cortar → deshacer = estado original
    │   └── serializer_tests.cpp
    └── addon/                      pruebas del addon desde JS (node:test)
        └── addon-load.test.mjs
```

La clase `audio_buffer` que se borró la reemplaza `juce::AudioBuffer<float>`. El sample rate y los canales quedan como metadatos de la fuente (`core::source_info`), y las muestras decodificadas las guarda `audio_engine`.

Convención de nombres: `snake_case` para clases, funciones y variables, igual que el código que ya existe. Las clases de JUCE conservan su estilo.

## 4. Modelo de datos

```
project
├── sample_rate (48000 por defecto)
├── sources: source_id → { ruta del archivo dentro del proyecto, duración, canales }
└── tracks[]
    ├── id, nombre, muted
    └── clips[]
        ├── id, source_id
        ├── timeline_start      dónde empieza en la línea de tiempo (en samples)
        ├── source_start/end    qué parte de la fuente se usa (cortar = partir esto)
        ├── gain_db             Volumen
        ├── fade_in / fade_out  Desvanecer (duración + curva)
        ├── speed               Velocidad (0.5×–2×)
        └── effects[]           Efectos (tipo + parámetros)
```

- Las posiciones se guardan en **samples (`int64_t`)**, no en segundos con `double`, para que cortar y mover sean exactos.
- **Cortar** no toca el audio: parte un clip en dos que apuntan a la misma fuente con rangos distintos. Por eso deshacer es inmediato.
- **Formato de archivo**: cada proyecto es una carpeta `Episodio 3.sgproj/` con:
  - `project.json`: la edición. La escribe y la lee **solo el motor**.
  - `meta.json`: nombre, favorito, fechas, duración y picos de la miniatura. La escribe **TypeScript**, para mostrar Inicio y Mis proyectos sin cargar el motor.
  - `audio/`: grabaciones y copias de los audios importados, para que el proyecto no se rompa si el usuario mueve o borra el original.

## 5. Hilos (la parte más delicada)

| Hilo | Qué hace | Reglas |
|---|---|---|
| **Principal de Node/Electron** | Recibe las llamadas de la API, aplica comandos al modelo y compila el `playback_graph` | El modelo solo se toca aquí, así que no necesita locks |
| **Audio** (callback de JUCE) | Lee el graph actual y mezcla; actualiza posición y niveles en atómicos | **Nunca** reservar memoria, bloquear un mutex, leer disco ni llamar a JS |
| **Trabajadores** (`juce::ThreadPool`) | Decodificar importaciones, calcular picos, exportar | Avisan a JS con `Napi::ThreadSafeFunction` / Promesas |
| **Escritura de grabación** | `juce::AudioFormatWriter::ThreadedWriter` vacía la FIFO a disco | El hilo de audio solo escribe en la FIFO |

Cómo llega una edición al audio sin locks (`audio/playback/graph_exchange.h`):
1. La UI llama a `execute(project_id, { type: "split_clip", ... })`.
2. `command_history` aplica el comando al `project`.
3. Se compila un `playback_graph` nuevo e inmutable (arreglos planos de clips con punteros a los buffers ya decodificados).
4. Se publica con un intercambio atómico de puntero. El hilo de audio toma el nuevo en su siguiente bloque.
5. El graph viejo se libera en el hilo principal, nunca en el de audio. El hilo de audio marca el graph que está usando ("hazard pointer") y el hilo principal solo libera los que ya no están marcados.
6. La función regresa el estado nuevo del proyecto como objeto JS y React vuelve a dibujar.

Los eventos de alta frecuencia (posición del cursor y nivel del micrófono) se mandan a JS a ~30 Hz como máximo, no en cada bloque de audio: un hilo notificador del addon lee solo atómicos y usa una `ThreadSafeFunction`.

Si no hay tarjeta de sonido (el servidor del CI, por ejemplo) o se define `SOUNDSGOOD_AUDIO_DEVICE=virtual`, `device_service` usa una **salida virtual**: un hilo que pide bloques al ritmo del tiempo real. El transporte avanza igual, así que las pruebas de punta a punta funcionan sin audio.

## 6. API que ve TypeScript

Todo lo que tarda es asíncrono (devuelve `Promise`).

```ts
// ciclo de vida y dispositivos
init(): Promise<void>
shutdown(): void
listDevices(): DeviceInfo[]
setDevices({ input, output }): Promise<void>

// proyectos
openProject(projectId, folder): Promise<ProjectState>  // lee project.json y decodifica el audio
saveProject(projectId, folder?): ProjectState         // escribe project.json (atómico); folder = carpeta actual
closeProject(projectId): void                          // lo quita de la memoria, sin guardar
listOpenProjects(): string[]
getMixPeaks(projectId, count): Promise<Float32Array>   // miniatura de la mezcla

// edición
execute(projectId, command): ProjectState  // command = { type: 'split_clip', clipId, at }
undo(projectId): ProjectState
redo(projectId): ProjectState               // ProjectState incluye canUndo / canRedo

// medios
importFile(projectId, path): Promise<ProjectState>   // copia, decodifica y agrega pista
getPeaks(sourceId, samplesPerPeak): Promise<Float32Array>

// transporte (pestaña activa)
setActiveProject(projectId): void
play(): void; pause(): void; seek(seconds): void
onTransport(cb: ({ position, duration, playing }) => void)

// grabación
startRecording(simulated): RecordingInput   // abre el micrófono (o la entrada simulada)
stopRecording(): Take                       // archivo temporal
commitTake(projectId, takeId): Promise<ProjectState> // "Usar": decodifica y mueve a audio/
discardTake(takeId): void                   // "descartar y regrabar"
onRecording(cb: ({ recording, level, position, sampleRate }) => void)  // nivel RMS y tiempo, ~30 Hz

// vista previa (¿Suena bien? y Elegir sonidos)
previewFile(path): Promise<PreviewState>    // carga y reproduce
previewTake(takeId): Promise<PreviewState>
previewPlay(); previewPause(); previewSeek(seconds); previewStop()
onPreview(cb: ({ playing, position, length }) => void)

// exportación (format: 'wav' | 'flac' | 'ogg'; quality: 'light' | 'recommended' | 'maximum')
estimateExport(projectId, format): Promise<{ light, recommended, maximum }>   // bytes
exportProject(projectId, path, { format, quality }, onProgress?): Promise<{ bytes }>
cancelExport(): boolean   // la Promise de exportProject se rechaza con code 'EXPORT_CANCELLED'
```

Solo se reproduce el proyecto de la pestaña activa. Los demás siguen cargados, pero en silencio.

## 7. Integración con Electron: un problema que hay que arreglar primero

**Resuelto.** `lib/node-napi.def` dice `LIBRARY node.exe`, pero en Electron el proceso se llama `electron.exe` (y al empaquetarlo, `SoundsGood.exe`), así que el addon no cargaba ("The specified module could not be found"). Se resolvió igual que en node-gyp, con un *delay-load hook*:

1. El addon se enlaza con `/DELAYLOAD:node.exe` y `delayimp.lib`.
2. `lib/win_delay_load_hook.cpp`: cuando se pide `node.exe`, regresa el módulo del proceso actual (`GetModuleHandle(NULL)`).

Como el addon solo usa N-API, que es estable entre versiones, el mismo `.node` sirve en Node (pruebas) y en Electron. `tests/addon/addon-load.test.mjs` verifica las dos cosas.

El addon se carga en el **proceso principal** de Electron y el renderer habla con él por IPC a través del preload. Si más adelante un crash del motor tumba la app, se puede mover a un `utilityProcess` sin cambiar la API.

Hay que validar pronto que el `MessageManager` de JUCE funcione dentro del proceso de Electron. Los callbacks de audio de WASAPI corren en sus propios hilos, pero algunos avisos de `AudioDeviceManager` pasan por el loop de mensajes.

## 8. CMake

Dividir la librería actual en dos, más un target de tests:

```
soundsgood-core   (STATIC)  core/*            → juce_core
soundsgood-audio  (STATIC)  audio/*, api/*    → soundsgood-core + juce_audio_*, juce_dsp
soundsgood-addon  (MODULE)  addon/addon.cpp   → soundsgood-audio + N-API (con delay-load)
soundsgood-tests  (EXE)     tests/*           → soundsgood-core + soundsgood-audio (Catch2)
soundsgood-engine (EXE)     cli/main.cpp      → solo con -DSOUNDSGOOD_BUILD_CLI=ON
```

## 9. Riesgos técnicos

| Tema | Detalle | Propuesta |
|---|---|---|
| **Exportar a .m4a (AAC) en Windows** | JUCE no trae codificador AAC para Windows. Escribe WAV, FLAC y OGG; MP3 solo con LAME externo | **Decidido:** solo WAV, FLAC y OGG este semestre. Los niveles de kbps del mockup se traducen a calidad de OGG |
| **Importar .m4a/.mp3** | MP3 viene activado en JUCE 9. El lector de Windows Media de JUCE no acepta .m4a | **Resuelto en la etapa 3:** se importan WAV, AIFF, FLAC, OGG y MP3. M4A quedaría para después con Media Foundation (código propio) |
| **Velocidad sin cambiar el tono** | Remuestrear es fácil pero cambia el tono (efecto ardilla). Mantener el tono requiere time-stretch | **Decidido:** SoundTouch (LGPL, enlazada como DLL). El clip se procesa en segundo plano cuando cambia la velocidad y se guarda el resultado, para no hacer time-stretch en tiempo real |
| **Memoria** | Decodificar todo a RAM: ~23 MB por minuto estéreo a 48 kHz (la pista de 12:44 de los mockups ≈ 290 MB) | Empezar en RAM; si pesa, cambiar a `juce::BufferingAudioReader` sin tocar la API |

## 10. Orden de implementación

Ver [`plan.md`](plan.md).
