cmake_minimum_required(VERSION 3.22)

project(SoundsGoodEngine VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(MINGW)
    message(FATAL_ERROR
        "JUCE no soporta MinGW. Configura el proyecto con MSVC, por ejemplo:\n"
        "  cmake -S audio-engine -B audio-engine/build -G \"Visual Studio 18 2026\"")
endif()

# --------------------------------------------------
# JUCE
# --------------------------------------------------

if(NOT EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/external/JUCE/CMakeLists.txt)
    message(FATAL_ERROR
        "No se encontró JUCE. Descarga el submódulo con:\n"
        "  git submodule update --init --recursive")
endif()

add_subdirectory(external/JUCE)

# Los módulos de JUCE se compilan una sola vez en esta librería estática,
# que después comparten el ejecutable y el addon de Node.
add_library(soundsgood-juce STATIC)

target_link_libraries(
    soundsgood-juce
    PRIVATE
    juce::juce_audio_basics
    juce::juce_audio_devices
    juce::juce_audio_formats
    juce::juce_dsp
    PUBLIC
    juce::juce_recommended_config_flags
    juce::juce_recommended_warning_flags
)

target_compile_definitions(
    soundsgood-juce
    PUBLIC
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=0
    INTERFACE
    $<TARGET_PROPERTY:soundsgood-juce,COMPILE_DEFINITIONS>
)

target_include_directories(
    soundsgood-juce
    INTERFACE
    $<TARGET_PROPERTY:soundsgood-juce,INCLUDE_DIRECTORIES>
)

set_target_properties(soundsgood-juce PROPERTIES
    POSITION_INDEPENDENT_CODE ON
)

# --------------------------------------------------
# Standalone executable
# --------------------------------------------------

add_executable(soundsgood-engine
    src/cli/main.cpp
)

target_link_libraries(
    soundsgood-engine
    PRIVATE
    soundsgood-juce
)

# --------------------------------------------------
# Node.js native addon
# --------------------------------------------------

add_library(soundsgood-addon MODULE
    src/addon.cpp
)

target_link_libraries(
    soundsgood-addon
    PRIVATE
    soundsgood-juce
)

target_include_directories(
    soundsgood-addon
    PRIVATE
    ${CMAKE_SOURCE_DIR}/../node_modules/node-addon-api
    ${CMAKE_SOURCE_DIR}/../node-headers/include/node
)

# Import library de N-API generada a partir del .def con lib.exe de MSVC
set(NODE_NAPI_DEF ${CMAKE_CURRENT_SOURCE_DIR}/lib/node-napi.def)
set(NODE_NAPI_LIB ${CMAKE_CURRENT_BINARY_DIR}/node-napi.lib)

add_custom_command(
    OUTPUT ${NODE_NAPI_LIB}
    COMMAND ${CMAKE_AR} /nologo /machine:x64 /def:${NODE_NAPI_DEF} /out:${NODE_NAPI_LIB}
    DEPENDS ${NODE_NAPI_DEF}
    COMMENT "Generando import library de N-API"
)

add_custom_target(node-napi-lib DEPENDS ${NODE_NAPI_LIB})
add_dependencies(soundsgood-addon node-napi-lib)

target_link_libraries(
    soundsgood-addon
    PRIVATE
    ${NODE_NAPI_LIB}
)

set_target_properties(soundsgood-addon PROPERTIES
    PREFIX ""
    SUFFIX ".node"
)
