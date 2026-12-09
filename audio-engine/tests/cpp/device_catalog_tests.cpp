#include <catch2/catch_test_macros.hpp>

#include <chrono>
#include <string>
#include <thread>

#include <juce_events/juce_events.h>

#include "audio/audio_engine.h"
#include "audio/devices/device_catalog.h"
#include "audio/engine_error.h"

using namespace soundsgood;

// La lista depende de la computadora (en el CI puede no haber tarjeta de sonido),
// así que estas pruebas revisan su forma y los errores, no nombres concretos.

TEST_CASE("list_devices regresa nombres válidos y el predeterminado está en la lista", "[devices]")
{
    const juce::ScopedJuceInitialiser_GUI juce_init;
    const auto devices = audio::list_devices();

    for (const auto& name : devices.outputs)
        REQUIRE_FALSE(name.empty());
    for (const auto& name : devices.inputs)
        REQUIRE_FALSE(name.empty());
    REQUIRE((devices.default_output.empty() || audio::contains_device(devices.outputs, devices.default_output)));
    REQUIRE((devices.default_input.empty() || audio::contains_device(devices.inputs, devices.default_input)));
    if (!devices.outputs.empty() || !devices.inputs.empty())
        REQUIRE_FALSE(devices.type_name.empty());
}

TEST_CASE("Elegir un dispositivo que no existe da un error claro y no cambia la elección", "[devices]")
{
    const juce::ScopedJuceInitialiser_GUI juce_init;
    audio::audio_engine engine;
    engine.start_output(true);

    std::string output_error;
    try
    {
        engine.set_output_device("Bocina que no existe 123");
    }
    catch (const engine_error& error)
    {
        output_error = error.what();
    }
    REQUIRE(output_error.find("No se encontró la salida de audio \"Bocina que no existe 123\"") != std::string::npos);
    REQUIRE_THROWS_AS(engine.set_input_device("Micrófono que no existe 123"), engine_error);

    REQUIRE(engine.output_device().empty());
    REQUIRE(engine.input_device().empty());
}

TEST_CASE("Vacío elige el predeterminado; con la salida virtual no se abre ninguna tarjeta", "[devices]")
{
    const juce::ScopedJuceInitialiser_GUI juce_init;
    audio::audio_engine engine;
    engine.start_output(true);

    REQUIRE(engine.set_output_device("").virtual_device);
    REQUIRE_NOTHROW(engine.set_input_device(""));

    const auto devices = audio::list_devices();
    if (!devices.inputs.empty())
    {
        engine.set_input_device(devices.inputs.front());
        REQUIRE(engine.input_device() == devices.inputs.front());
    }
}

TEST_CASE("No se puede cambiar el micrófono mientras se graba", "[devices]")
{
    const juce::ScopedJuceInitialiser_GUI juce_init;
    audio::audio_engine engine;
    engine.start_recording(true);
    REQUIRE_THROWS_AS(engine.set_input_device(""), engine_error);
    std::this_thread::sleep_for(std::chrono::milliseconds(100));
    engine.stop_recording();
    REQUIRE_NOTHROW(engine.set_input_device(""));
}
