#include <catch2/catch_test_macros.hpp>
#include <catch2/catch_approx.hpp>
#include <limits>
#include "audio/dsp/clip_effects.h"
#include "audio/playback/playback_graph.h"
#include "audio/playback/timeline_renderer.h"
#include "core/commands/command_history.h"
#include "core/serialization/project_serializer.h"

using namespace soundsgood;

TEST_CASE("Eco genera repeticiones decrecientes independientes por canal", "[effects]")
{
    juce::AudioBuffer<float> buffer(2, 48000);
    buffer.clear(); buffer.setSample(0, 0, 1);
    audio::apply_clip_effects(buffer, 48000, 0.5, 0);
    REQUIRE(buffer.getSample(0, 0) == 1);
    REQUIRE(buffer.getSample(0, 14400) == Catch::Approx(0.5));
    REQUIRE(buffer.getSample(0, 28800) == Catch::Approx(0.2));
    REQUIRE(buffer.getSample(0, 43200) == Catch::Approx(0.08));
    REQUIRE(buffer.getMagnitude(1, 0, 48000) == 0);
}

TEST_CASE("Reverberación produce cola finita y bypass conserva cada muestra", "[effects]")
{
    for (int channels : {1, 2})
    {
        juce::AudioBuffer<float> buffer(channels, 48000);
        buffer.clear(); buffer.setSample(0, 0, 1);
        audio::apply_clip_effects(buffer, 48000, 0, 0);
        REQUIRE(buffer.getSample(0, 0) == 1);
        REQUIRE(buffer.getMagnitude(0, 1, 47999) == 0);
        audio::apply_clip_effects(buffer, 48000, 0, 1);
        REQUIRE(buffer.getMagnitude(0, 1000, 47000) > 0);
        for (int c = 0; c < channels; ++c)
            for (int i = 0; i < 48000; ++i) REQUIRE(std::isfinite(buffer.getSample(c, i)));
    }
}

TEST_CASE("Efectos se guardan, se deshacen y un corte conserva el sonido", "[effects]")
{
    core::project project("effects");
    const auto source = project.add_source("a.wav", 48000, 1).id;
    project.add_track_with_source(source, "a");
    const auto id = project.tracks()[0].clips[0].id;
    core::command_history history;
    history.execute(project, core::set_clip_effects{id, 0.5, 0.4});
    history.undo(project); REQUIRE(project.tracks()[0].clips[0].echo == 0);
    history.redo(project); REQUIRE(project.tracks()[0].clips[0].echo == 0.5);
    const auto before = project;
    REQUIRE_THROWS(history.execute(project, core::set_clip_effects{id, -1, 0}));
    REQUIRE(project == before);
    REQUIRE_THROWS(project.set_clip_effects(id, 0, std::numeric_limits<double>::quiet_NaN()));
    auto input = std::make_shared<juce::AudioBuffer<float>>(1, 48000);
    input->clear(); input->setSample(0, 0, 1);
    auto compile = [&] { return audio::compile_graph(project, [&](const std::string&) { return input; }); };
    juce::AudioBuffer<float> original(2, 48000), split(2, 48000);
    audio::render_block(*compile(), 0, original, 0, 48000);
    project.split_clip(id, 15000);
    project = core::from_json("effects", core::to_json(project));
    const auto graph = compile();
    for (int offset = 0; offset < 48000; offset += 127)
        audio::render_block(*graph, offset, split, offset, std::min(127, 48000 - offset));
    for (int c = 0; c < 2; ++c)
        for (int i = 0; i < 48000; ++i) REQUIRE(original.getSample(c, i) == split.getSample(c, i));
}


TEST_CASE("Ganancia y cortes reutilizan DSP pero cambiar efectos invalida su caché", "[effects][cache]")
{
    core::project p("cache");
    const auto source = p.add_source("a.wav", 48000, 1).id;
    p.add_track_with_source(source, "a");
    const auto id = p.tracks()[0].clips[0].id;
    auto input = std::make_shared<juce::AudioBuffer<float>>(1, 48000);
    input->clear(); input->setSample(0, 0, 1);
    p.set_clip_speed(id, 0.5);
    p.set_clip_effects(id, 0.5, 0.3);
    auto lookup = [&](const std::string&) { return input; };
    const auto original = audio::compile_graph(p, lookup);
    p.set_clip_gain(id, -6);
    const auto gain = audio::compile_graph(p, lookup, original.get());
    REQUIRE(gain->clips[0].buffer == original->clips[0].buffer);
    p.split_clip(id, 24000);
    const auto split = audio::compile_graph(p, lookup, gain.get());
    REQUIRE(split->clips[0].buffer == split->clips[1].buffer);
    REQUIRE(split->clips[0].buffer == original->clips[0].buffer);
    p.set_clip_effects(id, 0.8, 0.3);
    const auto changed = audio::compile_graph(p, lookup, split.get());
    REQUIRE(changed->clips[0].buffer != split->clips[0].buffer);
    REQUIRE(changed->clips[1].buffer == split->clips[1].buffer);
}
