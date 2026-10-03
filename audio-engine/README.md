# How to build and run

The audio engine is built on top of [JUCE](https://juce.com/) (v9.0.3), which is included as a git submodule in *"audio-engine/external/JUCE/"*.

### *1. Install the requirements*

- **CMake 3.22 or newer.** Download it from the official [download website](https://cmake.org/download/). Install and make sure to agree to add CMake to `PATH` environment variable. To use the Visual Studio 2026 generator, CMake 4.2 or newer is required.
- **Visual Studio (2022 or 2026) with the *"Desktop development with C++"* workload.** JUCE does **not** support MinGW, so the project must be compiled with MSVC.

### *2. Download JUCE*

If you cloned the repository without its submodules, run the following from the project root directory (*"SoundsGood/"*):

`git submodule update --init --recursive`

When cloning from scratch, you can use `git clone --recurse-submodules` instead.

### *3. Setup the CMake project*

Run `cmake -S audio-engine -B audio-engine/build -G "Visual Studio 18 2026"` in your terminal (while on the project root directory) to set the *"audio-engine/"* folder as the source and *"audio-engine/build/"* as the output directory (where the generated files will be placed). Use `-G "Visual Studio 17 2022"` if you have Visual Studio 2022 instead.

If there is an old *"audio-engine/build/"* folder generated with MinGW, delete it first, since CMake can't change the compiler of an existing build folder.

### *4. Build the project*

Run `cmake --build audio-engine/build --config Release` to build. The first build takes a few minutes because JUCE's modules have to be compiled.

In case there already were generated files in the output folder, they will be replaced by the new ones, so you don't have to worry about deleting the old ones.

### *5. Run the project*

Use either the terminal or the executable file to run the built application. It should be located at *"audio-engine/build/Release/soundsgood-engine.exe"*, unless the `CMakeLists.txt` file was modified. For example, `soundsgood-engine.exe init` initializes the default audio output device.
