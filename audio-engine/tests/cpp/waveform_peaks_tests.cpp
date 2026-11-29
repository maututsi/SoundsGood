#include <catch2/catch_approx.hpp>
#include <catch2/catch_test_macros.hpp>

#include "audio/analysis/waveform_peaks.h"
#include "test_signals.h"

using soundsgood::audio::compute_peaks;
namespace test = soundsgood::test;

TEST_CASE("El silencio da picos en cero", "[peaks]")
{
    juce::AudioBuffer<float> silence(1, 1000);
    silence.clear();

    const auto peaks = compute_peaks(silence, 100);
    REQUIRE(peaks.size() == 20);
    for (float value : peaks)
        REQUIRE(value == 0.0f);
}

TEST_CASE("Un impulso aparece solo en su bloque", "[peaks]")
{
    const auto peaks = compute_peaks(test::impulse(1, 1000, 250), 100);

    REQUIRE(peaks[2 * 2 + 1] == 1.0f); // bloque 2 (samples 200–299), máximo
    for (size_t i = 0; i < peaks.size(); ++i)
        if (i != 5)
            REQUIRE(peaks[i] == 0.0f);
}

TEST_CASE("Un seno da mínimos y máximos cerca de su amplitud", "[peaks]")
{
    const auto peaks = compute_peaks(test::sine(1, 4800, 100, 48000, 0.8f), 480); // 480 = un ciclo completo

    for (size_t i = 0; i < peaks.size(); i += 2)
    {
        REQUIRE(peaks[i] == Catch::Approx(-0.8f).margin(0.01));
        REQUIRE(peaks[i + 1] == Catch::Approx(0.8f).margin(0.01));
    }
}

TEST_CASE("Los picos toman en cuenta todos los canales", "[peaks]")
{
    juce::AudioBuffer<float> stereo(2, 10);
    stereo.clear();
    stereo.setSample(0, 3, 0.5f);
    stereo.setSample(1, 4, -0.7f);

    const auto peaks = compute_peaks(stereo, 10);
    REQUIRE(peaks == std::vector<float>{-0.7f, 0.5f});
}

TEST_CASE("El último bloque puede ser más corto", "[peaks]")
{
    const auto peaks = compute_peaks(test::impulse(1, 1050, 1049), 100);
    REQUIRE(peaks.size() == 22);
    REQUIRE(peaks.back() == 1.0f);
}

TEST_CASE("samples_per_peak debe ser positivo", "[peaks]")
{
    REQUIRE_THROWS(compute_peaks(test::impulse(1, 10, 0), 0));
}
