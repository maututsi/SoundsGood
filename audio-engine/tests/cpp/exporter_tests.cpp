// Etapa 8: exportar la mezcla a WAV, FLAC y OGG. Todo sin tarjeta de sonido:
// se compara el archivo exportado (decodificado de nuevo) con el render offline.

#include <catch2/catch_approx.hpp>
#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers_string.hpp>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <vector>

#include <juce_audio_formats/juce_audio_formats.h>

#include "audio/export/exporter.h"
#include "audio/playback/timeline_renderer.h"
#include "core/model/project.h"
#include "test_signals.h"

using namespace soundsgood;
using audio::export_format;
using audio::export_quality;

namespace
{
    constexpr int rate = core::project_sample_rate;

    std::shared_ptr<const juce::AudioBuffer<float>> shared(juce::AudioBuffer<float> buffer)
    {
        return std::make_shared<const juce::AudioBuffer<float>>(std::move(buffer));
    }

    /** Dos clips que se enciman (un seno estéreo y una rampa mono con volumen) y un silencio al final. */
    audio::playback_graph sample_graph()
    {
        audio::playback_graph graph;
        graph.length = rate * 3 / 2;
        graph.clips.push_back({shared(test::sine(2, rate, 440, rate, 0.4f)), 0, 0, rate});
        audio::graph_clip ramp{shared(test::ramp(1, rate / 2)), rate / 2, 0, rate / 2};
        ramp.processing.gain = 0.5f;
        graph.clips.push_back(ramp);
        return graph;
    }

    juce::AudioBuffer<float> render(const audio::playback_graph& graph)
    {
        juce::AudioBuffer<float> out(2, static_cast<int>(graph.length));
        audio::render_block(graph, 0, out, 0, out.getNumSamples());
        return out;
    }

    struct decoded
    {
        juce::AudioBuffer<float> audio;
        double sample_rate = 0;
        int bits = 0;
        bool floating = false;
    };

    decoded read(const juce::File& file)
    {
        juce::AudioFormatManager formats;
        formats.registerBasicFormats();
        std::unique_ptr<juce::AudioFormatReader> reader(formats.createReaderFor(file));
        REQUIRE(reader != nullptr);
        decoded result;
        result.sample_rate = reader->sampleRate;
        result.bits = static_cast<int>(reader->bitsPerSample);
        result.floating = reader->usesFloatingPointData;
        result.audio.setSize(static_cast<int>(reader->numChannels), static_cast<int>(reader->lengthInSamples));
        REQUIRE(reader->read(&result.audio, 0, result.audio.getNumSamples(), 0, true, true));
        return result;
    }

    std::int64_t export_to(const audio::playback_graph& graph, export_format format, export_quality quality,
                           const juce::File& file)
    {
        std::atomic<bool> cancel{false};
        return audio::export_mix(graph, {format, quality}, file, {}, cancel);
    }

    float max_difference(const juce::AudioBuffer<float>& a, const juce::AudioBuffer<float>& b)
    {
        REQUIRE(a.getNumChannels() == b.getNumChannels());
        REQUIRE(a.getNumSamples() == b.getNumSamples());
        float worst = 0;
        for (int ch = 0; ch < a.getNumChannels(); ++ch)
            for (int i = 0; i < a.getNumSamples(); ++i)
                worst = std::max(worst, std::abs(a.getSample(ch, i) - b.getSample(ch, i)));
        return worst;
    }

    /** Una mezcla larga con partes distintas (tonos, ruido y silencio) para probar el estimado. */
    audio::playback_graph varied_graph(int seconds)
    {
        juce::AudioBuffer<float> buffer(2, seconds * rate);
        juce::Random random(42);
        for (int i = 0; i < buffer.getNumSamples(); ++i)
        {
            const int second = i / rate;
            float value = 0;
            if (second % 4 == 0)
                value = 0.3f * std::sin(2.0f * juce::MathConstants<float>::pi * (220.0f + 40.0f * second) * i / rate);
            else if (second % 4 == 1)
                value = 0.2f * (random.nextFloat() * 2 - 1);
            else if (second % 4 == 2)
                value = 0.25f * std::sin(2.0f * juce::MathConstants<float>::pi * 660.0f * i / rate)
                      + 0.05f * (random.nextFloat() * 2 - 1);
            buffer.setSample(0, i, value);
            buffer.setSample(1, i, value * 0.8f);
        }
        audio::playback_graph graph;
        graph.length = buffer.getNumSamples();
        graph.clips.push_back({shared(std::move(buffer)), 0, 0, graph.length});
        return graph;
    }
}

TEST_CASE("WAV de 32 bits flotante guarda exactamente el render offline", "[export]")
{
    test::temp_dir dir;
    const auto graph = sample_graph();
    const auto file = dir.path.getChildFile("mezcla.wav");

    export_to(graph, export_format::wav, export_quality::maximum, file);
    const auto result = read(file);

    REQUIRE(result.sample_rate == rate);
    REQUIRE(result.floating);
    REQUIRE(max_difference(result.audio, render(graph)) == 0.0f);
}

TEST_CASE("WAV y FLAC de 16 y 24 bits difieren del render solo por la cuantización", "[export]")
{
    test::temp_dir dir;
    const auto graph = sample_graph();
    const auto expected = render(graph);

    for (const auto quality : {export_quality::light, export_quality::recommended})
    {
        const int bits = quality == export_quality::light ? 16 : 24;
        const float step = 1.0f / static_cast<float>(1 << (bits - 1));
        const auto wav = dir.path.getChildFile("mezcla-" + juce::String(bits) + ".wav");
        const auto flac = dir.path.getChildFile("mezcla-" + juce::String(bits) + ".flac");
        export_to(graph, export_format::wav, quality, wav);
        export_to(graph, export_format::flac, quality, flac);

        const auto from_wav = read(wav);
        const auto from_flac = read(flac);
        CAPTURE(bits);
        REQUIRE(from_wav.bits == bits);
        REQUIRE(from_flac.bits == bits);
        // Hasta dos pasos: el redondeo al escribir y la escala distinta al leer (±32767 / 32768).
        REQUIRE(max_difference(from_wav.audio, expected) <= 2 * step);
        // FLAC no pierde nada: da exactamente lo mismo que el WAV de la misma profundidad.
        REQUIRE(max_difference(from_flac.audio, from_wav.audio) == 0.0f);
    }
}

TEST_CASE("OGG conserva la duración y la energía de la mezcla", "[export]")
{
    test::temp_dir dir;
    const auto graph = sample_graph();
    const auto expected = render(graph);

    for (const auto quality : {export_quality::light, export_quality::recommended, export_quality::maximum})
    {
        const auto file = dir.path.getChildFile("mezcla.ogg");
        export_to(graph, export_format::ogg, quality, file);
        const auto result = read(file);
        CAPTURE(static_cast<int>(quality));
        REQUIRE(result.sample_rate == rate);
        REQUIRE(result.audio.getNumChannels() == 2);
        // Duración: la misma, con un margen de 10 ms.
        REQUIRE(std::abs(result.audio.getNumSamples() - expected.getNumSamples()) <= rate / 100);
        // Energía de cada canal dentro de un 10 %.
        const int n = std::min(result.audio.getNumSamples(), expected.getNumSamples());
        for (int ch = 0; ch < 2; ++ch)
            REQUIRE(test::rms(result.audio.getReadPointer(ch), n)
                    == Catch::Approx(test::rms(expected.getReadPointer(ch), n)).epsilon(0.10));
    }
}

TEST_CASE("Cada formato y nivel genera un archivo válido con la codificación esperada", "[export]")
{
    test::temp_dir dir;
    const auto graph = sample_graph();

    struct expected_file
    {
        export_format format;
        export_quality quality;
        const char* name;
        int bits;
        bool floating;
    };
    const std::vector<expected_file> cases = {
        {export_format::wav, export_quality::light, "a.wav", 16, false},
        {export_format::wav, export_quality::recommended, "b.wav", 24, false},
        {export_format::wav, export_quality::maximum, "c.wav", 32, true},
        {export_format::flac, export_quality::light, "a.flac", 16, false},
        {export_format::flac, export_quality::recommended, "b.flac", 24, false},
        {export_format::flac, export_quality::maximum, "c.flac", 24, false},
        {export_format::ogg, export_quality::light, "a.ogg", 0, false},
        {export_format::ogg, export_quality::recommended, "b.ogg", 0, false},
        {export_format::ogg, export_quality::maximum, "c.ogg", 0, false},
    };
    for (const auto& c : cases)
    {
        CAPTURE(c.name);
        const auto file = dir.path.getChildFile(c.name);
        const auto bytes = export_to(graph, c.format, c.quality, file);
        REQUIRE(bytes == file.getSize());
        REQUIRE(bytes > 0);
        const auto result = read(file);
        REQUIRE(result.sample_rate == rate);
        REQUIRE(result.audio.getNumChannels() == 2);
        if (c.bits > 0)
        {
            REQUIRE(result.bits == c.bits);
            REQUIRE(result.floating == c.floating);
        }
    }

    // FLAC Máxima solo comprime más: el mismo audio en un archivo igual o más chico.
    REQUIRE(dir.path.getChildFile("c.flac").getSize() <= dir.path.getChildFile("b.flac").getSize());
    REQUIRE(max_difference(read(dir.path.getChildFile("c.flac")).audio,
                           read(dir.path.getChildFile("b.flac")).audio) == 0.0f);
    // Más calidad en OGG, archivo más grande.
    REQUIRE(dir.path.getChildFile("a.ogg").getSize() < dir.path.getChildFile("b.ogg").getSize());
    REQUIRE(dir.path.getChildFile("b.ogg").getSize() < dir.path.getChildFile("c.ogg").getSize());
}

TEST_CASE("El tamaño estimado se acerca al del archivo exportado", "[export][estimate]")
{
    test::temp_dir dir;

    SECTION("WAV es exacto salvo el encabezado")
    {
        const auto graph = sample_graph();
        for (const auto quality : {export_quality::light, export_quality::recommended, export_quality::maximum})
        {
            const auto file = dir.path.getChildFile("mezcla.wav");
            const auto real = export_to(graph, export_format::wav, quality, file);
            const auto estimate = audio::estimate_export_size(graph, {export_format::wav, quality});
            CAPTURE(static_cast<int>(quality), real, estimate);
            REQUIRE(std::abs(real - estimate) <= 100);
        }
    }

    SECTION("FLAC y OGG de una mezcla corta se codifican completos: casi exactos")
    {
        const auto graph = sample_graph();
        for (const auto format : {export_format::flac, export_format::ogg})
        {
            const auto file = dir.path.getChildFile(format == export_format::flac ? "corta.flac" : "corta.ogg");
            const auto real = export_to(graph, format, export_quality::recommended, file);
            const auto estimate = audio::estimate_export_size(graph, {format, export_quality::recommended});
            CAPTURE(static_cast<int>(format), real, estimate);
            REQUIRE(static_cast<double>(estimate) == Catch::Approx(static_cast<double>(real)).epsilon(0.02));
        }
    }

    SECTION("FLAC y OGG de una mezcla larga se estiman con tramos, dentro de un 20 %")
    {
        const auto graph = varied_graph(60);
        for (const auto format : {export_format::flac, export_format::ogg})
            for (const auto quality : {export_quality::light, export_quality::maximum})
            {
                const auto file = dir.path.getChildFile(format == export_format::flac ? "larga.flac" : "larga.ogg");
                const auto real = export_to(graph, format, quality, file);
                const auto estimate = audio::estimate_export_size(graph, {format, quality});
                CAPTURE(static_cast<int>(format), static_cast<int>(quality), real, estimate);
                REQUIRE(static_cast<double>(estimate) == Catch::Approx(static_cast<double>(real)).epsilon(0.20));
            }
    }

    SECTION("Un proyecto vacío pesa 0")
    {
        REQUIRE(audio::estimate_export_size(audio::playback_graph{}, {export_format::ogg, export_quality::light}) == 0);
    }
}

TEST_CASE("La exportación avisa su avance y se puede cancelar sin dejar archivos", "[export]")
{
    test::temp_dir dir;
    const auto graph = varied_graph(5);
    const auto file = dir.path.getChildFile("mezcla.flac");

    SECTION("El avance sube hasta 1")
    {
        std::vector<double> steps;
        std::atomic<bool> cancel{false};
        audio::export_mix(graph, {export_format::flac, export_quality::light}, file,
                          [&](double fraction) { steps.push_back(fraction); }, cancel);
        REQUIRE(steps.size() > 2);
        REQUIRE(std::is_sorted(steps.begin(), steps.end()));
        REQUIRE(steps.back() == 1.0);
        REQUIRE_FALSE(dir.path.getChildFile("mezcla.flac.part").exists());
    }

    SECTION("Cancelar a la mitad lanza export_cancelled y no deja el archivo ni el .part")
    {
        std::atomic<bool> cancel{false};
        REQUIRE_THROWS_AS(audio::export_mix(graph, {export_format::flac, export_quality::light}, file,
                                            [&](double fraction) { if (fraction > 0.3) cancel = true; }, cancel),
                          audio::export_cancelled);
        REQUIRE_FALSE(file.exists());
        REQUIRE_FALSE(dir.path.getChildFile("mezcla.flac.part").exists());
    }

    SECTION("Cancelar no toca un archivo que ya existía con ese nombre")
    {
        REQUIRE(file.replaceWithText("anterior"));
        std::atomic<bool> cancel{true};
        REQUIRE_THROWS_AS(audio::export_mix(graph, {export_format::flac, export_quality::light}, file, {}, cancel),
                          audio::export_cancelled);
        REQUIRE(file.loadFileAsString() == "anterior");
    }
}

TEST_CASE("Exportar un proyecto vacío da un error claro y crea la carpeta que falta", "[export]")
{
    test::temp_dir dir;
    std::atomic<bool> cancel{false};
    REQUIRE_THROWS_WITH(audio::export_mix(audio::playback_graph{}, {}, dir.path.getChildFile("vacío.wav"), {}, cancel),
                        "El proyecto está vacío: no hay nada que exportar.");

    const auto nested = dir.path.getChildFile("Exportados").getChildFile("Podcast").getChildFile("ep 1.wav");
    export_to(sample_graph(), export_format::wav, export_quality::light, nested);
    REQUIRE(nested.existsAsFile());
}
