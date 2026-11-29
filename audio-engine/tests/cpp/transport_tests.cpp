#include <catch2/catch_test_macros.hpp>

#include <chrono>
#include <thread>

#include "audio/devices/device_service.h"
#include "audio/playback/transport.h"
#include "test_signals.h"

using namespace soundsgood;

namespace
{
    std::shared_ptr<const audio::playback_graph> graph_of(int length)
    {
        auto source = std::make_shared<const juce::AudioBuffer<float>>(test::ramp(2, length));
        return std::make_shared<const audio::playback_graph>(audio::playback_graph{length, {{source, 0, 0, length}}});
    }

    /** Simula un bloque del dispositivo de audio. */
    juce::AudioBuffer<float> pull(audio::transport& transport, int samples)
    {
        juce::AudioBuffer<float> buffer(2, samples);
        buffer.clear();
        transport.getNextAudioBlock(juce::AudioSourceChannelInfo(&buffer, 0, samples));
        return buffer;
    }
}

TEST_CASE("Sin grafo, el transporte da silencio y no avanza", "[transport]")
{
    audio::transport transport;
    transport.play();

    const auto out = pull(transport, 64);
    REQUIRE(out.getMagnitude(0, 64) == 0.0f);
    REQUIRE(transport.snapshot().position == 0);
    REQUIRE_FALSE(transport.snapshot().playing);
}

TEST_CASE("Al reproducir, entrega el audio y avanza la posición", "[transport]")
{
    audio::transport transport;
    transport.set_graph(graph_of(1000));
    transport.play();

    const auto first = pull(transport, 256);
    const auto second = pull(transport, 256);

    REQUIRE(transport.snapshot().position == 512);
    REQUIRE(transport.snapshot().playing);
    REQUIRE(first.getSample(0, 0) == test::ramp(2, 1000).getSample(0, 0));
    REQUIRE(second.getSample(0, 0) == test::ramp(2, 1000).getSample(0, 256));
}

TEST_CASE("En pausa no avanza ni suena", "[transport]")
{
    audio::transport transport;
    transport.set_graph(graph_of(1000));
    transport.play();
    pull(transport, 100);
    transport.pause();

    const auto out = pull(transport, 100);
    REQUIRE(out.getMagnitude(0, 100) == 0.0f);
    REQUIRE(transport.snapshot().position == 100);
}

TEST_CASE("seek mueve el cursor y se limita a la duración", "[transport]")
{
    audio::transport transport;
    transport.set_graph(graph_of(1000));

    transport.seek(400);
    REQUIRE(transport.snapshot().position == 400);
    transport.play();
    const auto out = pull(transport, 10);
    REQUIRE(out.getSample(0, 0) == test::ramp(2, 1000).getSample(0, 400));
    REQUIRE(transport.snapshot().position == 410);

    transport.seek(5000);
    REQUIRE(transport.snapshot().position == 1000);
    transport.seek(-10);
    REQUIRE(transport.snapshot().position == 0);
}

TEST_CASE("Al llegar al final se detiene, y play vuelve a empezar", "[transport]")
{
    audio::transport transport;
    transport.set_graph(graph_of(300));
    transport.play();

    pull(transport, 256);
    pull(transport, 256);
    REQUIRE_FALSE(transport.snapshot().playing);
    REQUIRE(transport.snapshot().position == 300);

    transport.play();
    REQUIRE(transport.snapshot().position == 0);
    REQUIRE(transport.snapshot().playing);
}

TEST_CASE("Un grafo más corto acerca el cursor al nuevo final", "[transport]")
{
    audio::transport transport;
    transport.set_graph(graph_of(1000));
    transport.seek(900);

    transport.set_graph(graph_of(500));
    REQUIRE(transport.snapshot().position == 500);
    REQUIRE(transport.snapshot().length == 500);
}

TEST_CASE("La salida virtual avanza el transporte al ritmo del tiempo real", "[transport][device]")
{
    audio::transport transport;
    transport.set_graph(graph_of(48000 * 10));
    audio::device_service output(48000);

    const auto info = output.start(transport, true);
    REQUIRE(info.virtual_device);

    transport.play();
    std::this_thread::sleep_for(std::chrono::milliseconds(300));
    const auto position = transport.snapshot().position;
    output.stop();

    // ~0.3 s = ~14 400 samples; margen amplio para máquinas lentas.
    REQUIRE(position > 4800);
    REQUIRE(position < 48000);
}
