# How to build and run

### *1. Download and install CMake*

Download CMake from the official [download website](https://cmake.org/download/).

Install and make sure to agree to add CMake to `PATH` environment variable.

### *2. Setup the CMake project*

Run `cmake -S audio-engine -B audio-engine/build` in your terminal (while on the project root directory, *"SoundsGood/"*, in this case) to set the *"audio-engine/"* folder as the source and *"audio-engine/build/"* as the output directory (where the generated files will be placed).

### *3. Build the project*

Run `cmake --build audio-engine/build` to build. This compiles the code and generates all the CMake files.

In case there already were generated files in the output folder, they will be replaced by the new ones, so you don't have to worry about deleting the old ones.

### *4. Run the project*

Use either the terminal or the executable file to run the built application. It should be called *"soundsgood-engine.exe"*, unless the `CMakeLists.txt` file was modified.
