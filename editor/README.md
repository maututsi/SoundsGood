## Project Setup

### Install

```bash
$ npm install
```

### Audio engine

The app loads the C++ audio engine from `resources/engine/soundsgood-addon.node`. Build it (and copy it there) with:

```bash
$ npm run build:engine
```

See [`../audio-engine/README.md`](../audio-engine/README.md) for the requirements. If the addon is missing, the app still opens and shows how to build it.

### Development

```bash
$ npm run dev
```

### Tests

```bash
# Unit tests: main process (Node) and React components (jsdom), with Vitest
$ npm test

# End-to-end: builds the engine and the app, then drives the real Electron app with Playwright
$ npm run test:e2e
```

### Build

```bash
# For windows
$ npm run build:win

# For macOS
$ npm run build:mac

# For Linux
$ npm run build:linux
```
