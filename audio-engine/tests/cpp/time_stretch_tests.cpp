#include <catch2/catch_test_macros.hpp>
#include <catch2/catch_approx.hpp>
#include "audio/dsp/time_stretch.h"
#include "test_signals.h"

TEST_CASE("SoundTouch cambia duración sin cambiar el tono", "[stretch]")
{
    const auto input = soundsgood::test::sine(2, 96000, 440, 48000);
    for (double speed : {0.5, 1.0, 2.0})
    {
        const auto output = soundsgood::audio::stretch_audio(input, 48000, speed);
        REQUIRE(output.getNumSamples() == static_cast<int>(96000 / speed));
        // Cruces por cero en el centro: excluye latencia y bordes del algoritmo.
        const int start = output.getNumSamples() / 4, end = 3 * output.getNumSamples() / 4;
        int crossings = 0;
        for (int i = start + 1; i < end; ++i)
            if (output.getSample(0, i - 1) <= 0 && output.getSample(0, i) > 0) ++crossings;
        REQUIRE(crossings * 48000.0 / (end - start) == Catch::Approx(440).margin(5));
        REQUIRE(output.getRMSLevel(0, start, end - start) > 0.1f);
    }
}

TEST_CASE("Velocidad neutra conserva muestras y rangos inválidos se rechazan", "[stretch]")
{
    const auto input = soundsgood::test::ramp(1, 100);
    const auto output = soundsgood::audio::stretch_audio(input, 48000, 1);
    for (int i = 0; i < 100; ++i) REQUIRE(output.getSample(0, i) == input.getSample(0, i));
    REQUIRE_THROWS(soundsgood::audio::stretch_audio(input, 48000, 0));
    REQUIRE_THROWS(soundsgood::audio::stretch_audio(input, 48000, 3));
}

#include "core/model/project.h"
#include "core/commands/command_history.h"
#include "core/serialization/project_serializer.h"
#include "audio/playback/playback_graph.h"
#include "audio/playback/timeline_renderer.h"

TEST_CASE("Velocidad conserva inicio, corte, historial y límites sin acumular redondeos", "[stretch][tools]")
{
    using namespace soundsgood;
    core::project p("speed");
    const auto source = p.add_source("a.wav", 96000, 1).id;
    const auto track = p.add_track("a").id;
    const auto id = p.add_clip(track, source, 1200, 101, 95999).id;
    core::command_history history;
    history.execute(p, core::set_clip_speed{id, 2});
    REQUIRE(p.tracks()[0].clips[0].timeline_start == 1200);
    REQUIRE(p.tracks()[0].clips[0].length() == 47949);
    history.undo(p); REQUIRE(p.tracks()[0].clips[0].length() == 95898);
    history.redo(p);
    for (int i = 0; i < 10; ++i) { p.set_clip_speed(id, 0.73); p.set_clip_speed(id, 1); }
    REQUIRE(p.tracks()[0].clips[0].source_start == 101);
    REQUIRE(p.tracks()[0].clips[0].source_end == 95999);
    p.set_clip_speed(id, 2);
    p.set_clip_effects(id, 0.3, 0.2);
    auto source_buffer = std::make_shared<juce::AudioBuffer<float>>(test::sine(1, 96000, 440, 48000));
    auto compile = [&] { return audio::compile_graph(p, [&](const std::string&) { return source_buffer; }); };
    const int count = static_cast<int>(p.length());
    juce::AudioBuffer<float> before(2, count), after(2, count);
    audio::render_block(*compile(), 0, before, 0, count);
    p.split_clip(id, 20001);
    p = core::from_json("speed", core::to_json(p));
    audio::render_block(*compile(), 0, after, 0, count);
    for (int i = 0; i < count; ++i) REQUIRE(before.getSample(0, i) == after.getSample(0, i));
    const auto old = p;
    REQUIRE_THROWS(p.set_clip_speed(id, 2.01));
    REQUIRE(p == old);
}


TEST_CASE("Velocidad conserva frecuencias distintas por canal sin introducir DC", "[stretch][quality]")
{
    juce::AudioBuffer<float> input(2, 192000);
    for (int ch = 0; ch < 2; ++ch)
        for (int i = 0; i < input.getNumSamples(); ++i)
            input.setSample(ch, i, static_cast<float>(0.2 * std::sin(2 * juce::MathConstants<double>::pi * (ch == 0 ? 220 : 880) * i / 48000)));
    for (double speed : {0.5, 0.73, 1.5, 2.0})
    {
        const auto output = soundsgood::audio::stretch_audio(input, 48000, speed);
        for (int ch = 0; ch < 2; ++ch)
        {
            const int start = output.getNumSamples() / 4, count = output.getNumSamples() / 2;
            const auto* samples = output.getReadPointer(ch, start);
            REQUIRE(soundsgood::test::rising_zero_crossings(samples, count) * 48000.0 / count
                == Catch::Approx(ch == 0 ? 220 : 880).margin(5));
            double mean = 0;
            for (int i = 0; i < count; ++i) { REQUIRE(std::isfinite(samples[i])); mean += samples[i]; }
            REQUIRE(std::abs(mean / count) < 0.001);
            REQUIRE(output.getRMSLevel(ch, start, count) > 0.08f);
            REQUIRE(output.getMagnitude(ch, start, count) < 0.3f);
        }
    }
}

TEST_CASE("Cadena completa procesa una frase musical y permite generar muestras de escucha", "[tools][quality]")
{
    using namespace soundsgood;
    constexpr int rate = 48000, length = rate * 6;
    auto input = std::make_shared<juce::AudioBuffer<float>>(2, length);
    input->clear();
    const double notes[] = {261.63, 329.63, 392.0, 523.25};
    for (int ch = 0; ch < 2; ++ch)
        for (int i = 0; i < rate * 4; ++i)
        {
            const double t = (i % rate) / static_cast<double>(rate);
            const double envelope = std::min(1.0, t * 100) * std::exp(-5 * t);
            const double phase = 2 * juce::MathConstants<double>::pi * notes[i / rate] * t;
            input->setSample(ch, i, static_cast<float>(0.18 * envelope * (std::sin(phase) + 0.3 * std::sin(2 * phase + ch * 0.2))));
        }
    struct variant { const char* file; double speed, echo, reverb, gain; bool fades; };
    const variant variants[] = {
        {"A-original.wav", 1, 0, 0, 0, false}, {"B-eco.wav", 1, 0.65, 0, 0, false},
        {"C-reverberacion.wav", 1, 0, 0.7, 0, false}, {"D-velocidad-0.5.wav", 0.5, 0, 0, 0, false},
        {"E-velocidad-2.wav", 2, 0, 0, 0, false}, {"F-todas.wav", 0.73, 0.5, 0.4, -3, true}
    };
    const auto folder = juce::SystemStats::getEnvironmentVariable("SOUNDSGOOD_AUDITION_DIR", {});
    for (const auto& v : variants)
    {
        core::project p("quality");
        const auto source = p.add_source("phrase.wav", length, 2).id;
        p.add_track_with_source(source, "phrase");
        const auto id = p.tracks()[0].clips[0].id;
        p.set_clip_speed(id, v.speed); p.set_clip_effects(id, v.echo, v.reverb); p.set_clip_gain(id, v.gain);
        if (v.fades) p.set_clip_fades(id, rate / 4, rate, true);
        const auto graph = audio::compile_graph(p, [&](const std::string&) { return input; });
        juce::AudioBuffer<float> output(2, static_cast<int>(graph->length));
        audio::render_block(*graph, 0, output, 0, output.getNumSamples());
        for (int ch = 0; ch < 2; ++ch)
        {
            REQUIRE(output.getMagnitude(ch, 0, output.getNumSamples()) < 1);
            REQUIRE(output.getRMSLevel(ch, 0, output.getNumSamples()) > 0.01);
            for (int i = 0; i < output.getNumSamples(); ++i) REQUIRE(std::isfinite(output.getSample(ch, i)));
        }
        if (folder.isNotEmpty())
        {
            const juce::File dir(folder);
            REQUIRE(dir.createDirectory().wasOk());
            test::write_audio(dir.getChildFile(v.file), output, rate, test::file_format::wav);
        }
    }
}
