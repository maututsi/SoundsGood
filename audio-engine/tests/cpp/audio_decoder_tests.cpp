#include <catch2/catch_approx.hpp>
#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers_string.hpp>

#include <cmath>

#include "audio/engine_error.h"
#include "audio/sources/audio_decoder.h"
#include "test_signals.h"

using namespace soundsgood;
using Catch::Matchers::ContainsSubstring;

namespace
{
    constexpr double project_rate = 48000.0;

    float max_difference(const float* a, const float* b, int length)
    {
        float worst = 0;
        for (int i = 0; i < length; ++i)
            worst = std::max(worst, std::abs(a[i] - b[i]));
        return worst;
    }

    int peak_index(const float* samples, int length)
    {
        int best = 0;
        for (int i = 1; i < length; ++i)
            if (std::abs(samples[i]) > std::abs(samples[best]))
                best = i;
        return best;
    }
}

TEST_CASE("WAV a 48 kHz se decodifica sin cambios", "[decoder]")
{
    test::temp_dir dir;
    const auto original = test::sine(2, 4800, 440, project_rate);
    const auto file = dir.path.getChildFile("seno.wav");
    test::write_audio(file, original, project_rate, test::file_format::wav, 24);

    const auto decoded = audio::decode_file(file, project_rate);

    REQUIRE(decoded.channels == 2);
    REQUIRE(decoded.length == 4800);
    REQUIRE(decoded.original_sample_rate == 48000.0);
    for (int ch = 0; ch < 2; ++ch)
        REQUIRE(max_difference(decoded.buffer->getReadPointer(ch), original.getReadPointer(ch), 4800) < 1e-5f);
}

TEST_CASE("WAV a 44.1 kHz se convierte a 48 kHz conservando duración y tono", "[decoder]")
{
    test::temp_dir dir;
    const auto file = dir.path.getChildFile("seno-44100.wav");
    test::write_audio(file, test::sine(1, 44100, 440, 44100), 44100, test::file_format::wav);

    const auto decoded = audio::decode_file(file, project_rate);

    REQUIRE(decoded.channels == 1);
    REQUIRE(decoded.length == 48000);
    // 440 Hz durante 1 s: ~440 cruces por cero, igual que antes de convertir.
    REQUIRE(std::abs(test::rising_zero_crossings(decoded.buffer->getReadPointer(0), 48000) - 440) <= 1);
}

TEST_CASE("Convertir de frecuencia no desplaza el audio en el tiempo", "[decoder]")
{
    // Un impulso en 0.1 s debe seguir en 0.1 s: a 48 kHz, cerca del sample 4800.
    test::temp_dir dir;
    const auto file = dir.path.getChildFile("impulso.wav");
    test::write_audio(file, test::impulse(1, 44100, 4410), 44100, test::file_format::wav);

    const auto decoded = audio::decode_file(file, project_rate);

    REQUIRE(std::abs(peak_index(decoded.buffer->getReadPointer(0), static_cast<int>(decoded.length)) - 4800) <= 1);
}

TEST_CASE("FLAC se decodifica dentro de la precisión de 16 bits", "[decoder]")
{
    test::temp_dir dir;
    const auto original = test::sine(2, 9600, 1000, project_rate);
    const auto file = dir.path.getChildFile("seno.flac");
    test::write_audio(file, original, project_rate, test::file_format::flac, 16);

    const auto decoded = audio::decode_file(file, project_rate);

    REQUIRE(decoded.length == 9600);
    REQUIRE(decoded.format_name == "FLAC file");
    REQUIRE(max_difference(decoded.buffer->getReadPointer(0), original.getReadPointer(0), 9600) < 2.0f / 32768.0f);
}

TEST_CASE("OGG Vorbis (con pérdida) conserva duración y energía", "[decoder]")
{
    test::temp_dir dir;
    const auto original = test::sine(2, 48000, 440, project_rate);
    const auto file = dir.path.getChildFile("seno.ogg");
    test::write_audio(file, original, project_rate, test::file_format::ogg, 16);

    const auto decoded = audio::decode_file(file, project_rate);

    REQUIRE(decoded.channels == 2);
    REQUIRE(std::abs(decoded.length - 48000) <= 1024);
    const int length = static_cast<int>(std::min<std::int64_t>(decoded.length, 48000));
    REQUIRE(test::rms(decoded.buffer->getReadPointer(0), length)
            == Catch::Approx(test::rms(original.getReadPointer(0), length)).epsilon(0.1));
}

TEST_CASE("Archivos de más de dos canales se reducen a estéreo", "[decoder]")
{
    test::temp_dir dir;
    const auto original = test::ramp(4, 1000);
    const auto file = dir.path.getChildFile("cuatro-canales.wav");
    test::write_audio(file, original, project_rate, test::file_format::wav, 24);

    const auto decoded = audio::decode_file(file, project_rate);

    REQUIRE(decoded.channels == 2);
    REQUIRE(max_difference(decoded.buffer->getReadPointer(1), original.getReadPointer(1), 1000) < 1e-5f);
}

TEST_CASE("MP3 se decodifica (si existe el archivo de prueba)", "[decoder][mp3]")
{
    const juce::File file(juce::String(SOUNDSGOOD_FIXTURES_DIR) + "/sine-440hz-1s.mp3");
    if (!file.existsAsFile())
        SKIP("Falta test-fixtures/sine-440hz-1s.mp3 (1 s de seno a 440 Hz)");

    const auto decoded = audio::decode_file(file, project_rate);

    // Los MP3 agregan silencio al inicio y al final del cuadro: se permite un margen.
    REQUIRE(std::abs(decoded.length - 48000) <= 4800);
    const int crossings = test::rising_zero_crossings(decoded.buffer->getReadPointer(0), static_cast<int>(decoded.length));
    REQUIRE(std::abs(crossings - 440) <= 50);
}

TEST_CASE("Un archivo que no es audio da un error claro", "[decoder]")
{
    test::temp_dir dir;
    const auto file = dir.path.getChildFile("notas.wav");
    file.replaceWithText("esto no es audio");

    REQUIRE_THROWS_WITH(audio::decode_file(file, project_rate), ContainsSubstring("No se pudo abrir notas.wav"));
}

TEST_CASE("Un archivo que no existe da un error claro", "[decoder]")
{
    test::temp_dir dir;
    REQUIRE_THROWS_AS(audio::decode_file(dir.path.getChildFile("no-existe.wav"), project_rate), engine_error);
}

TEST_CASE("resample_channel calcula la duración de salida", "[decoder]")
{
    std::vector<float> input(22050, 0.0f);
    REQUIRE(audio::resample_channel(input.data(), 22050, 22050, 48000).size() == 48000);
    REQUIRE(audio::resample_channel(input.data(), 22050, 96000, 48000).size() == 11025);
}
