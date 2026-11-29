# How to build and test

The audio engine is built on top of [JUCE](https://juce.com/) (v9.0.3) and tested with [Catch2](https://github.com/catchorg/Catch2) (v3.16.1). Both are included as git submodules in *"audio-engine/external/"*. The engine is compiled as a Node-API addon (*"soundsgood-addon.node"*) that the Electron app in *"editor/"* loads.

See [*"docs/arquitectura-motor.md"*](../docs/arquitectura-motor.md) for the architecture and [*"docs/plan.md"*](../docs/plan.md) for the development plan.

### *1. Install the requirements*

- **Visual Studio (2022 or 2026) with the *"Desktop development with C++"* workload.** JUCE does **not** support MinGW, so the project must be compiled with MSVC. The build scripts use the CMake that ships with Visual Studio, so a separate CMake install is not needed.
- **Node.js 22 or newer.**

### *2. Download the dependencies*

From the project root directory (*"SoundsGood/"*):

```
git submodule update --init --recursive
npm install
cd editor && npm install
```

When cloning from scratch, you can use `git clone --recurse-submodules` instead of the first command. The root `npm install` downloads `node-addon-api`, and the one in *"editor/"* downloads Electron, which the addon tests use.

### *3. Build the addon*

From *"audio-engine/"*:

`npm run build`

This configures *"audio-engine/build/"* with the right Visual Studio generator (only the first time) and compiles the addon to *"build/Release/soundsgood-addon.node"*. The first build takes a few minutes because JUCE's modules have to be compiled.

If there is an old *"audio-engine/build/"* folder generated with MinGW, the script will ask you to delete it, since CMake can't change the compiler of an existing build folder.

To use the engine in the app, run `npm run build:engine` from *"editor/"* instead: it does the same build and copies the addon to *"editor/resources/engine/"*.

### *4. Run the tests*

From *"audio-engine/"*:

| Command | What it does |
|---|---|
| `npm test` | Runs all the engine tests |
| `npm run test:cpp` | Builds `soundsgood-tests` and runs the C++ tests (*"tests/cpp/"*) with CTest. The test audio files are generated on each run; the MP3 test is skipped unless *"test-fixtures/sine-440hz-1s.mp3"* exists (1 s of a 440 Hz sine) |
| `npm run test:addon` | Builds the addon and checks from JavaScript (*"tests/addon/"*) that it loads both in Node and inside `electron.exe` |

### *Options*

| Environment variable | Use |
|---|---|
| `SOUNDSGOOD_ENGINE_BUILD_DIR` | Build folder to use instead of *"audio-engine/build/"* |
| `SOUNDSGOOD_CMAKE` | Path to a `cmake.exe` other than the one bundled with Visual Studio |
| `SOUNDSGOOD_ADDON` | Addon file that *"tests/addon/"* should load |
| `SOUNDSGOOD_AUDIO_DEVICE` | Set to `virtual` (when running the app) to use a virtual audio output: playback advances without a sound card and without making sound. The engine falls back to it automatically if no output device can be opened |
| `SOUNDSGOOD_AUDIO_INPUT` | Set to `simulated` (when running the app) to record a generated 440 Hz tone instead of opening the microphone. The end-to-end tests use it |

| CMake option | Default | Use |
|---|---|---|
| `SOUNDSGOOD_BUILD_TESTS` | `ON` | Builds `soundsgood-tests` |
| `SOUNDSGOOD_BUILD_CLI` | `OFF` | Builds the command line tool (*"src/cli/"*), which is out of scope this semester |
