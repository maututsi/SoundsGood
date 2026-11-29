#include <catch2/catch_test_macros.hpp>

#include "audio/playback/preview_player.h"
#include "test_signals.h"

using namespace soundsgood;

namespace
{
    std::shared_ptr<const juce::AudioBuffer<float>> buffer_of(int channels, int length)
    {
        return std::make_shared<const juce::AudioBuffer<float>>(test::ramp(channels, length));
    }

    /** Simula un bloque del dispositivo: la vista previa se suma a lo que ya había. */
    juce::AudioBuffer<float> pull(audio::preview_player& player, int samples, float base = 0.0f)
    {
        juce::AudioBuffer<float> buffer(2, samples);
        for (int c = 0; c < 2; ++c)
            juce::FloatVectorOperations::fill(buffer.getWritePointer(c), base, samples);
        player.render_add(buffer, 0, samples);
        return buffer;
    }
}

TEST_CASE("Sin audio o en pausa, la vista previa no suma nada ni avanza", "[preview]")
{
    audio::preview_player player;
    player.play();
    REQUIRE_FALSE(player.snapshot().playing);
    REQUIRE(pull(player, 64).getMagnitude(0, 64) == 0.0f);

    player.set_source(buffer_of(2, 1000));
    REQUIRE(player.snapshot().length == 1000);
    REQUIRE_FALSE(player.snapshot().playing);
    REQUIRE(pull(player, 64).getMagnitude(0, 64) == 0.0f);
    REQUIRE(player.snapshot().position == 0);
}

TEST_CASE("Al reproducir avanza la posición y suma las muestras del archivo", "[preview]")
{
    const auto expected = test::ramp(2, 1000);
    audio::preview_player player;
    player.set_source(buffer_of(2, 1000));
    player.play();

    const auto first = pull(player, 256, 0.25f);
    const auto second = pull(player, 256);

    REQUIRE(player.snapshot().position == 512);
    REQUIRE(player.snapshot().playing);
    REQUIRE(first.getSample(0, 10) == 0.25f + expected.getSample(0, 10));
    REQUIRE(second.getSample(1, 0) == expected.getSample(1, 256));
}

TEST_CASE("Un audio mono suena en los dos canales", "[preview]")
{
    audio::preview_player player;
    player.set_source(buffer_of(1, 100));
    player.play();
    const auto out = pull(player, 50);
    REQUIRE(out.getSample(0, 20) == out.getSample(1, 20));
    REQUIRE(out.getSample(1, 20) == test::ramp(1, 100).getSample(0, 20));
}

TEST_CASE("Al llegar al final se detiene, y play vuelve a empezar", "[preview]")
{
    audio::preview_player player;
    player.set_source(buffer_of(2, 300));
    player.play();

    const auto first = pull(player, 256);
    const auto last = pull(player, 256);
    REQUIRE_FALSE(player.snapshot().playing);
    REQUIRE(player.snapshot().position == 300);
    // Lo que sobra del último bloque queda en silencio.
    REQUIRE(last.getMagnitude(44, 256 - 44) == 0.0f);

    player.play();
    REQUIRE(player.snapshot().position == 0);
    REQUIRE(player.snapshot().playing);
}

TEST_CASE("seek mueve la posición y se limita a la duración", "[preview]")
{
    audio::preview_player player;
    player.set_source(buffer_of(2, 1000));
    player.seek(600);
    REQUIRE(player.snapshot().position == 600);
    player.play();
    const auto out = pull(player, 10);
    REQUIRE(out.getSample(0, 0) == test::ramp(2, 1000).getSample(0, 600));
    REQUIRE(player.snapshot().position == 610);

    player.seek(99999);
    REQUIRE(player.snapshot().position == 1000);
    player.seek(-5);
    REQUIRE(player.snapshot().position == 0);
}

TEST_CASE("Cambiar el audio detiene la vista previa y vuelve al inicio", "[preview]")
{
    audio::preview_player player;
    player.set_source(buffer_of(2, 1000));
    player.play();
    pull(player, 200);

    player.set_source(buffer_of(2, 50));
    REQUIRE_FALSE(player.snapshot().playing);
    REQUIRE(player.snapshot().position == 0);
    REQUIRE(player.snapshot().length == 50);

    player.set_source(nullptr);
    REQUIRE(player.snapshot().length == 0);
    player.play();
    REQUIRE_FALSE(player.snapshot().playing);
}

TEST_CASE("La vista previa no depende del transporte del proyecto", "[preview]")
{
    audio::transport project;
    audio::preview_player preview;
    audio::output_mixer mixer(project, preview);

    // El proyecto no tiene audio ni está sonando; la vista previa sí.
    preview.set_source(buffer_of(2, 1000));
    preview.play();

    juce::AudioBuffer<float> buffer(2, 128);
    mixer.getNextAudioBlock(juce::AudioSourceChannelInfo(&buffer, 0, 128));

    REQUIRE(buffer.getSample(0, 100) == test::ramp(2, 1000).getSample(0, 100));
    REQUIRE(preview.snapshot().position == 128);
    REQUIRE(project.snapshot().position == 0);
    REQUIRE_FALSE(project.snapshot().playing);
}
