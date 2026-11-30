#include <catch2/catch_test_macros.hpp>
#include <catch2/catch_approx.hpp>
#include <limits>
#include "audio/dsp/clip_processor.h"

using namespace soundsgood::audio;
using Catch::Approx;

TEST_CASE("Volumen en dB convierte amplitud sin recortar la mezcla", "[clip-processor]")
{
    const auto settings = prepare_clip_processing(6, 0, 0, 100, fade_curve::linear);
    REQUIRE(settings.gain == Approx(1.9952623).epsilon(0.00001));
    juce::AudioBuffer<float> buffer(2, 100);
    for (int ch = 0; ch < 2; ++ch)
        for (int i = 0; i < 100; ++i) buffer.setSample(ch, i, ch == 0 ? 0.75f : -0.5f);
    process_clip_block(buffer, 0, 100, 0, 100, settings);
    REQUIRE(buffer.getSample(0, 50) == Approx(0.75 * settings.gain));
    REQUIRE(buffer.getSample(1, 50) == Approx(-0.5 * settings.gain));
    REQUIRE(prepare_clip_processing(0, 0, 0, 100, fade_curve::linear).gain == 1.0f);
    REQUIRE(prepare_clip_processing(-6, 0, 0, 100, fade_curve::linear).gain == Approx(0.5011872));
}

TEST_CASE("Fades lineales y suaves tienen extremos y puntos intermedios exactos", "[clip-processor]")
{
    for (auto curve : {fade_curve::linear, fade_curve::smooth})
    {
        auto settings = prepare_clip_processing(0, 5, 5, 20, curve);
        REQUIRE(clip_envelope(settings, 0, 20) == 0);
        REQUIRE(clip_envelope(settings, 2, 20) == Approx(0.5));
        REQUIRE(clip_envelope(settings, 4, 20) == 1);
        REQUIRE(clip_envelope(settings, 10, 20) == 1);
        REQUIRE(clip_envelope(settings, 17, 20) == Approx(0.5));
        REQUIRE(clip_envelope(settings, 19, 20) == 0);
        REQUIRE(clip_envelope(settings, 1, 20) == Approx(curve == fade_curve::linear ? 0.25 : 0.15625));
    }
    auto overlap = prepare_clip_processing(0, 5, 5, 5, fade_curve::linear);
    REQUIRE(clip_envelope(overlap, 2, 5) == Approx(0.25));
    auto single = prepare_clip_processing(0, 1, 1, 1, fade_curve::linear);
    REQUIRE(clip_envelope(single, 0, 1) == 0);
}

TEST_CASE("El procesamiento por bloques conserva la envolvente absoluta del clip", "[clip-processor]")
{
    const auto settings = prepare_clip_processing(-3, 25, 35, 100, fade_curve::smooth);
    juce::AudioBuffer<float> whole(2, 100), chunks(2, 100);
    for (int ch = 0; ch < 2; ++ch)
        for (int i = 0; i < 100; ++i) whole.setSample(ch, i, static_cast<float>(i - 50) / 100);
    chunks.makeCopyOf(whole);
    process_clip_block(whole, 0, 100, 0, 100, settings);
    for (int offset = 0; offset < 100; offset += 13)
        process_clip_block(chunks, offset, std::min(13, 100 - offset), offset, 100, settings);
    for (int ch = 0; ch < 2; ++ch)
        for (int i = 0; i < 100; ++i) REQUIRE(chunks.getSample(ch, i) == whole.getSample(ch, i));
}

TEST_CASE("El procesador rechaza parámetros inválidos", "[clip-processor]")
{
    REQUIRE_THROWS(prepare_clip_processing(std::numeric_limits<double>::quiet_NaN(), 0, 0, 10, fade_curve::linear));
    REQUIRE_THROWS(prepare_clip_processing(25, 0, 0, 10, fade_curve::linear));
    REQUIRE_THROWS(prepare_clip_processing(-61, 0, 0, 10, fade_curve::linear));
    REQUIRE_THROWS(prepare_clip_processing(0, -1, 0, 10, fade_curve::linear));
    REQUIRE_THROWS(prepare_clip_processing(0, 0, 11, 10, fade_curve::linear));
    REQUIRE_THROWS(prepare_clip_processing(0, 0, 0, 0, fade_curve::linear));
    REQUIRE_THROWS(prepare_clip_processing(0, 0, 0, 10, static_cast<fade_curve>(42)));
}
