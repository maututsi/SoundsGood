#include <catch2/catch_approx.hpp>
#include <catch2/catch_test_macros.hpp>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <thread>

#include "audio/devices/input_service.h"
#include "audio/recording/recorder.h"
#include "test_signals.h"

using namespace soundsgood;

namespace
{
    /** Lee un WAV completo (sin convertir la frecuencia). */
    juce::AudioBuffer<float> read_wav(const juce::File& file, double* sample_rate = nullptr)
    {
        juce::WavAudioFormat wav;
        std::unique_ptr<juce::AudioFormatReader> reader(wav.createReaderFor(file.createInputStream().release(), true));
        REQUIRE(reader != nullptr);
        if (sample_rate != nullptr)
            *sample_rate = reader->sampleRate;
        juce::AudioBuffer<float> buffer(static_cast<int>(reader->numChannels), static_cast<int>(reader->lengthInSamples));
        reader->read(&buffer, 0, buffer.getNumSamples(), 0, true, true);
        return buffer;
    }

    /** Alimenta el recorder en bloques, como lo haría el hilo de audio. */
    void feed(audio::recorder& recorder, const juce::AudioBuffer<float>& signal, int block)
    {
        for (int start = 0; start < signal.getNumSamples(); start += block)
        {
            const int count = std::min(block, signal.getNumSamples() - start);
            const float* channels[2] = {signal.getReadPointer(0, start),
                                        signal.getReadPointer(signal.getNumChannels() - 1, start)};
            recorder.push(channels, signal.getNumChannels(), count);
        }
    }
}

TEST_CASE("El WAV grabado contiene exactamente las muestras que entraron", "[recorder]")
{
    test::temp_dir dir;
    const auto file = dir.path.getChildFile("toma.wav");
    // Un seno y una rampa en canales distintos, con bloques de tamaño irregular.
    juce::AudioBuffer<float> signal(2, 10000);
    signal.copyFrom(0, 0, test::sine(1, 10000, 440, 48000), 0, 0, 10000);
    signal.copyFrom(1, 0, test::ramp(1, 10000), 0, 0, 10000);

    audio::recorder recorder;
    recorder.start(file, 48000, 2);
    REQUIRE(recorder.recording());
    feed(recorder, signal, 333);
    recorder.stop();

    REQUIRE_FALSE(recorder.recording());
    REQUIRE(recorder.recorded() == 10000);
    REQUIRE(recorder.dropped() == 0);

    double rate = 0;
    const auto recorded = read_wav(file, &rate);
    REQUIRE(rate == 48000);
    REQUIRE(recorded.getNumChannels() == 2);
    REQUIRE(recorded.getNumSamples() == 10000);
    for (int c = 0; c < 2; ++c)
        for (int i = 0; i < 10000; ++i)
            REQUIRE(recorded.getSample(c, i) == signal.getSample(c, i));
}

TEST_CASE("Un micrófono mono se puede grabar en estéreo (se repite el canal)", "[recorder]")
{
    test::temp_dir dir;
    const auto file = dir.path.getChildFile("toma.wav");
    const auto mono = test::ramp(1, 2000);

    audio::recorder recorder;
    recorder.start(file, 44100, 2);
    feed(recorder, mono, 256);
    recorder.stop();

    const auto recorded = read_wav(file);
    REQUIRE(recorded.getNumChannels() == 2);
    REQUIRE(recorded.getNumSamples() == 2000);
    REQUIRE(recorded.getSample(0, 1234) == mono.getSample(0, 1234));
    REQUIRE(recorded.getSample(1, 1234) == mono.getSample(0, 1234));
}

TEST_CASE("Antes de start y después de stop los bloques se ignoran", "[recorder]")
{
    test::temp_dir dir;
    const auto file = dir.path.getChildFile("toma.wav");
    const auto signal = test::sine(1, 1000, 440, 48000);
    audio::recorder recorder;

    feed(recorder, signal, 100); // todavía no graba
    recorder.start(file, 48000, 1);
    feed(recorder, signal, 100);
    recorder.stop();
    feed(recorder, signal, 100); // ya no graba

    REQUIRE(recorder.recorded() == 1000);
    REQUIRE(read_wav(file).getNumSamples() == 1000);
}

TEST_CASE("El nivel RMS de un seno es su amplitud entre raíz de dos", "[recorder]")
{
    test::temp_dir dir;
    // 4800 samples de 480 Hz a 48 kHz = 48 periodos completos.
    const auto signal = test::sine(1, 4800, 480, 48000, 0.8f);
    const float* channels[1] = {signal.getReadPointer(0)};

    REQUIRE(audio::recorder::block_rms(channels, 1, 4800) == Catch::Approx(0.8 / std::sqrt(2.0)).margin(1e-4));

    audio::recorder recorder;
    REQUIRE(recorder.level() == 0.0f);
    recorder.start(dir.path.getChildFile("toma.wav"), 48000, 1);
    recorder.push(channels, 1, 4800);
    REQUIRE(recorder.level() == Catch::Approx(0.8 / std::sqrt(2.0)).margin(1e-4));

    // Silencio: el nivel baja a cero.
    juce::AudioBuffer<float> silence(1, 480);
    silence.clear();
    const float* quiet[1] = {silence.getReadPointer(0)};
    recorder.push(quiet, 1, 480);
    REQUIRE(recorder.level() == 0.0f);

    recorder.stop();
    REQUIRE(recorder.level() == 0.0f);
}

TEST_CASE("Si la FIFO se llena, se cuentan los samples perdidos", "[recorder]")
{
    test::temp_dir dir;
    // FIFO mínima (4096 samples) y un bloque más grande que ella.
    audio::recorder recorder(0.001);
    recorder.start(dir.path.getChildFile("toma.wav"), 48000, 1);
    const auto big = test::sine(1, 10000, 440, 48000);
    const float* channels[1] = {big.getReadPointer(0)};
    recorder.push(channels, 1, 10000);
    recorder.stop();

    REQUIRE(recorder.dropped() == 10000);
    REQUIRE(recorder.recorded() == 0);
}

TEST_CASE("La entrada simulada graba un tono de 440 Hz al ritmo del tiempo real", "[recorder][device]")
{
    test::temp_dir dir;
    const auto file = dir.path.getChildFile("toma.wav");
    audio::recorder recorder;
    audio::input_service input;

    const auto info = input.start(recorder, true);
    REQUIRE(info.simulated);
    REQUIRE(info.channels == 1);
    recorder.start(file, info.sample_rate, info.channels);
    std::this_thread::sleep_for(std::chrono::milliseconds(400));
    REQUIRE(recorder.level() > 0.05f);
    input.stop();
    recorder.stop();

    // ~0.4 s = ~19 200 samples; margen amplio para máquinas lentas.
    REQUIRE(recorder.recorded() > 4800);
    REQUIRE(recorder.recorded() < 48000 * 2);

    const auto recorded = read_wav(file);
    const int length = recorded.getNumSamples();
    const int crossings = test::rising_zero_crossings(recorded.getReadPointer(0), length);
    const double frequency = crossings * 48000.0 / length;
    REQUIRE(frequency == Catch::Approx(440).margin(10));
}
