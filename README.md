# Sounds Good

Editor de audio de escritorio: una app de Electron (`editor/`) con un motor de audio en C++ sobre JUCE (`audio-engine/`).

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

### Opciones útiles

| Variable de entorno | Para qué |
|---|---|
| `SOUNDSGOOD_AUDIO_DEVICE=virtual` | Reproducir sin tarjeta de sonido (el tiempo avanza, pero no suena) |
| `SOUNDSGOOD_AUDIO_INPUT=simulated` | Grabar un tono de 440 Hz en lugar del micrófono |

## Pruebas

| Dónde | Comando | Qué corre |
|---|---|---|
| `editor/` | `npm test` | Vitest: proceso principal y componentes de React |
| `editor/` | `npm run test:e2e` | Playwright: compila el motor y la app y prueba la app real |
| `audio-engine/` | `npm test` | Pruebas del motor (C++ con Catch2 y el addon en Node y Electron) |

Más detalle en [`editor/README.md`](editor/README.md) y [`audio-engine/README.md`](audio-engine/README.md).
