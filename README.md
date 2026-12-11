# Sounds Good

Editor de audio de escritorio: una app de Electron (`editor/`) con un motor de audio en C++ sobre JUCE (`audio-engine/`) y un backend local en Docker (`backend/`) para cuentas, la Biblioteca de sonidos y Tus audios.

- Plan por etapas: [`docs/plan.md`](docs/plan.md)
- Arquitectura del motor: [`docs/arquitectura-motor.md`](docs/arquitectura-motor.md)
- Reglas de ramas y pull requests: [`AGENTS.md`](AGENTS.md)

## Levantar la app en local

### Requisitos (solo la primera vez)

- Windows con **Visual Studio 2022 o 2026** y la carga de trabajo *"Desarrollo para el escritorio con C++"*. JUCE no funciona con MinGW. No hace falta instalar CMake aparte: se usa el que trae Visual Studio.
- **Node.js 22 o más nuevo.**

### Descargar dependencias (solo la primera vez, o cuando cambien)

Desde la raíz del repo (`SoundsGood/`):

```
git submodule update --init --recursive
npm install
cd editor
npm install
```

### Compilar el motor y abrir la app

Desde `editor/`:

```
npm run build:engine
npm run dev
```

- `npm run build:engine` compila el motor de audio y copia el addon a `editor/resources/engine/`. La primera vez tarda varios minutos porque compila JUCE; después solo compila lo que cambió. Hay que volver a correrlo cada vez que cambie algo en `audio-engine/` (por ejemplo, después de hacer pull).
- `npm run dev` abre la app con recarga en caliente para la interfaz.

Si el addon no está compilado, la app abre igual y muestra cómo compilarlo.

### Levantar el backend (cuentas, Biblioteca y Tus audios)

Hace falta **Docker Desktop**. La app funciona sin el backend (los proyectos son locales), pero Sonidos, Elegir sonidos y Mi cuenta lo necesitan.

1. La primera vez, consigue una clave de la API de Freesound en <https://freesound.org/apiv2/apply> (es gratis; pide una cuenta de Freesound). Copia `backend/.env.example` como `backend/.env` y pon la clave en `FREESOUND_API_KEY`. Sin clave, la Biblioteca muestra unos sonidos de demo (tonos generados) que salen de `backend/local-library/sonidos.json`; sirven para ver y probar Sonidos y Elegir sonidos. Para usar otro catálogo local, pon la ruta de tu JSON en `LOCAL_LIBRARY_FILE` (el formato está en `backend/src/library/local-library.ts`).
2. Desde `backend/`:

   ```
   docker compose up -d --build
   ```

Esto levanta la API en <http://localhost:3000>, PostgreSQL en el puerto 5433 y MinIO en el 9000 (consola web en <http://localhost:9001>, usuario `soundsgood`, contraseña `soundsgood-secret`). La API aplica las migraciones sola al arrancar. Para apagarlo: `docker compose down` (los datos se quedan en volúmenes de Docker; `docker compose down -v` los borra).

### Opciones útiles

| Variable de entorno | Para qué |
|---|---|
| `SOUNDSGOOD_AUDIO_DEVICE=virtual` | Reproducir sin tarjeta de sonido (el tiempo avanza, pero no suena) |
| `SOUNDSGOOD_AUDIO_INPUT=simulated` | Grabar un tono de 440 Hz en lugar del micrófono |
| `SOUNDSGOOD_API_URL=http://…` | Usar otro backend (por defecto `http://localhost:3000`) |

## Pruebas

| Dónde | Comando | Qué corre |
|---|---|---|
| `editor/` | `npm test` | Vitest: proceso principal y componentes de React |
| `editor/` | `npm run test:e2e` | Playwright: compila el motor y la app y prueba la app real |
| `editor/` | `SOUNDSGOOD_E2E_API_URL=http://localhost:3000 npx playwright test -g cuenta` | La prueba de la cuenta contra el backend real de Docker (ya compilada la app) |
| `audio-engine/` | `npm test` | Pruebas del motor (C++ con Catch2 y el addon en Node y Electron) |
| `backend/` | `npm test` | Vitest contra PostgreSQL y MinIO de Docker (`docker compose up -d db storage` antes); Freesound se simula |

Más detalle en [`editor/README.md`](editor/README.md) y [`audio-engine/README.md`](audio-engine/README.md).
