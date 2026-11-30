cmake_minimum_required(VERSION 3.22)

project(SoundsGoodEngine VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Los fuentes están en UTF-8 (comentarios, mensajes y nombres de pruebas en español).
# Sin esto MSVC los lee con la página de códigos de Windows y rompe los acentos.
add_compile_options($<$<CXX_COMPILER_ID:MSVC>:/utf-8>)

option(SOUNDSGOOD_BUILD_TESTS "Compilar las pruebas de C++ (Catch2)" ON)
option(SOUNDSGOOD_BUILD_CLI "Compilar el CLI del motor (fuera de alcance este semestre)" OFF)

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

# SoundTouch se distribuye como DLL reemplazable (LGPL); su fuente queda fijada
# por el submódulo. La utilidad de consola no forma parte de la app.
set(SOUNDSTRETCH OFF CACHE BOOL "" FORCE)
set(SOUNDTOUCH_DLL ON CACHE BOOL "" FORCE)
add_subdirectory(external/SoundTouch)
set_target_properties(SoundTouchDLL PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}")

# Los módulos de JUCE se compilan una sola vez en esta librería estática,
# que después comparten el addon de Node y las pruebas.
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
# Motor
#   soundsgood-core:  modelo del proyecto (C++ puro, sin JUCE)
#   soundsgood-audio: decodificación, reproducción, salida de audio y la capa api/
# --------------------------------------------------

add_library(soundsgood-core STATIC
    src/core/commands/command_history.cpp
    src/core/model/project.cpp
    src/core/serialization/project_serializer.cpp
)

target_include_directories(
    soundsgood-core
    PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/src
)

# El serializador usa juce::JSON (solo juce_core).
target_link_libraries(
    soundsgood-core
    PUBLIC
    soundsgood-juce
)

set_target_properties(soundsgood-core PROPERTIES
    POSITION_INDEPENDENT_CODE ON
)

add_library(soundsgood-audio STATIC
    src/audio/dsp/clip_effects.cpp
    src/audio/dsp/time_stretch.cpp
    src/audio/dsp/clip_processor.cpp
    src/audio/export/exporter.cpp
    src/audio/analysis/waveform_peaks.cpp
    src/audio/audio_engine.cpp
    src/audio/devices/device_catalog.cpp
    src/audio/devices/device_service.cpp
    src/audio/devices/input_service.cpp
    src/audio/playback/playback_graph.cpp
    src/audio/playback/preview_player.cpp
    src/audio/playback/timeline_renderer.cpp
    src/audio/playback/transport.cpp
    src/audio/recording/recorder.cpp
    src/audio/sources/audio_decoder.cpp
    src/api/engine_api.cpp
)

target_link_libraries(
    soundsgood-audio
    PUBLIC
    soundsgood-core
    soundsgood-juce
    SoundTouchDLL
)
target_include_directories(soundsgood-audio PRIVATE external/SoundTouch/source/SoundTouchDLL)

target_compile_definitions(
    soundsgood-audio
    PRIVATE
    SOUNDSGOOD_VERSION="${PROJECT_VERSION}"
)

set_target_properties(soundsgood-audio PROPERTIES
    POSITION_INDEPENDENT_CODE ON
)

# --------------------------------------------------
# CLI (desactivado por defecto)
# --------------------------------------------------

if(SOUNDSGOOD_BUILD_CLI)
    add_executable(soundsgood-engine
        src/cli/main.cpp
    )

    target_link_libraries(
        soundsgood-engine
        PRIVATE
        soundsgood-juce
    )
endif()

# --------------------------------------------------
# Node.js native addon
# --------------------------------------------------

add_library(soundsgood-addon MODULE
    src/addon/addon.cpp
    lib/win_delay_load_hook.cpp
)

target_link_libraries(
    soundsgood-addon
    PRIVATE
    soundsgood-audio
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
    delayimp
)

# node-napi.lib apunta a "node.exe", pero en Electron el proceso se llama distinto.
# Se pospone la carga para que lib/win_delay_load_hook.cpp la redirija al
# ejecutable actual (node.exe o electron.exe).
target_link_options(
    soundsgood-addon
    PRIVATE
    /DELAYLOAD:node.exe
)

set_target_properties(soundsgood-addon PROPERTIES
    PREFIX ""
    SUFFIX ".node"
)

# --------------------------------------------------
# Pruebas de C++ (Catch2 + CTest)
# --------------------------------------------------

if(SOUNDSGOOD_BUILD_TESTS)
    if(NOT EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/external/Catch2/CMakeLists.txt)
        message(FATAL_ERROR
            "No se encontró Catch2. Descarga el submódulo con:
"
            "  git submodule update --init --recursive")
    endif()

    enable_testing()

    add_subdirectory(external/Catch2)
    list(APPEND CMAKE_MODULE_PATH ${CMAKE_CURRENT_SOURCE_DIR}/external/Catch2/extras)
    include(Catch)

    add_executable(soundsgood-tests
        tests/cpp/clip_effects_tests.cpp
        tests/cpp/time_stretch_tests.cpp
        tests/cpp/clip_processor_tests.cpp
        tests/cpp/command_history_tests.cpp
        tests/cpp/device_catalog_tests.cpp
        tests/cpp/audio_decoder_tests.cpp
        tests/cpp/engine_api_tests.cpp
        tests/cpp/exporter_tests.cpp
        tests/cpp/graph_exchange_tests.cpp
        tests/cpp/import_tests.cpp
        tests/cpp/preview_player_tests.cpp
        tests/cpp/project_model_tests.cpp
        tests/cpp/project_persistence_tests.cpp
        tests/cpp/project_serializer_tests.cpp
        tests/cpp/recorder_tests.cpp
        tests/cpp/takes_tests.cpp
        tests/cpp/test_signals.cpp
        tests/cpp/timeline_renderer_tests.cpp
        tests/cpp/transport_tests.cpp
        tests/cpp/waveform_peaks_tests.cpp
        tests/cpp/utf8.manifest
    )

    target_link_libraries(
        soundsgood-tests
        PRIVATE
        soundsgood-audio
        Catch2::Catch2WithMain
    )

    target_compile_definitions(
        soundsgood-tests
        PRIVATE
        SOUNDSGOOD_EXPECTED_VERSION="${PROJECT_VERSION}"
        SOUNDSGOOD_FIXTURES_DIR="${CMAKE_CURRENT_SOURCE_DIR}/../test-fixtures"
    )

    catch_discover_tests(soundsgood-tests)
endif()
