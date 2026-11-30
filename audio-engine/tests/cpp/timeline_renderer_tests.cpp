#include <catch2/catch_test_macros.hpp>

#include "audio/playback/playback_graph.h"
#include "audio/playback/timeline_renderer.h"
#include "test_signals.h"

using namespace soundsgood;

namespace
{
    std::shared_ptr<const juce::AudioBuffer<float>> shared(juce::AudioBuffer<float> buffer)
    {
        return std::make_shared<const juce::AudioBuffer<float>>(std::move(buffer));
    }

    juce::AudioBuffer<float> render(const audio::playback_graph& graph, std::int64_t position, int length, int block = 0)
    {
        juce::AudioBuffer<float> out(2, length);
        if (block <= 0)
            block = length;
        for (int start = 0; start < length; start += block)
            audio::render_block(graph, position + start, out, start, std::min(block, length - start));
        return out;
    }
}

TEST_CASE("Un clip suena exactamente con las muestras de su fuente", "[renderer]")
{
    const auto source = shared(test::ramp(2, 200));
    audio::playback_graph graph{300, {{source, 100, 0, 200}}};

    const auto out = render(graph, 0, 300);

    for (int i = 0; i < 100; ++i)
        REQUIRE(out.getSample(0, i) == 0.0f);
    for (int i = 0; i < 200; ++i)
    {
        REQUIRE(out.getSample(0, 100 + i) == source->getSample(0, i));
        REQUIRE(out.getSample(1, 100 + i) == source->getSample(1, i));
    }
}

TEST_CASE("Renderizar en bloques chicos da lo mismo que en uno grande", "[renderer]")
{
    const auto source = shared(test::ramp(2, 1000));
    audio::playback_graph graph{1500, {{source, 250, 100, 900}}};

    const auto whole = render(graph, 0, 1500);
    const auto chunked = render(graph, 0, 1500, 64);

    for (int ch = 0; ch < 2; ++ch)
        for (int i = 0; i < 1500; ++i)
            REQUIRE(whole.getSample(ch, i) == chunked.getSample(ch, i));
}

TEST_CASE("source_start recorta el inicio de la fuente", "[renderer]")
{
    const auto source = shared(test::ramp(1, 100));
    audio::playback_graph graph{50, {{source, 0, 50, 50}}};

    const auto out = render(graph, 0, 50);
    REQUIRE(out.getSample(0, 0) == source->getSample(0, 50));
    REQUIRE(out.getSample(0, 49) == source->getSample(0, 99));
}

TEST_CASE("Una fuente mono suena en los dos canales", "[renderer]")
{
    const auto source = shared(test::ramp(1, 10));
    audio::playback_graph graph{10, {{source, 0, 0, 10}}};

    const auto out = render(graph, 0, 10);
    for (int i = 0; i < 10; ++i)
        REQUIRE(out.getSample(1, i) == source->getSample(0, i));
}

TEST_CASE("Los clips que se enciman se suman", "[renderer]")
{
    juce::AudioBuffer<float> ones(1, 10);
    for (int i = 0; i < 10; ++i)
        ones.setSample(0, i, 0.25f);
    const auto source = shared(std::move(ones));
    audio::playback_graph graph{15, {{source, 0, 0, 10}, {source, 5, 0, 10}}};

    const auto out = render(graph, 0, 15);
    REQUIRE(out.getSample(0, 2) == 0.25f);
    REQUIRE(out.getSample(0, 7) == 0.5f);
    REQUIRE(out.getSample(0, 12) == 0.25f);
}

TEST_CASE("Después del final hay silencio", "[renderer]")
{
    const auto source = shared(test::ramp(1, 10));
    audio::playback_graph graph{10, {{source, 0, 0, 10}}};

    const auto out = render(graph, 5, 20);
    REQUIRE(out.getSample(0, 4) == source->getSample(0, 9));
    for (int i = 5; i < 20; ++i)
        REQUIRE(out.getSample(0, i) == 0.0f);
}

TEST_CASE("compile_graph omite pistas silenciadas y fuentes sin cargar", "[renderer]")
{
    core::project p("demo");
    const auto a = p.add_source("a.wav", 100, 1).id;
    const auto b = p.add_source("b.wav", 50, 1).id;
    p.add_track_with_source(a, "a");
    p.add_track_with_source(b, "b");

    const auto buffer = shared(test::ramp(1, 100));
    const auto graph = audio::compile_graph(p, [&](const std::string& id) {
        return id == a ? buffer : nullptr;
    });

    REQUIRE(graph->length == 100);
    REQUIRE(graph->clips.size() == 1);
    REQUIRE(graph->clips[0].buffer == buffer);
}


TEST_CASE("Cortar conserva todas las muestras y silenciar deja solo las otras pistas", "[renderer][editing]")
{
    core::project p("edit");
    const auto a = p.add_source("a.wav", 200, 1).id;
    const auto b = p.add_source("b.wav", 200, 1).id;
    const auto first = p.add_track_with_source(a, "a").id;
    const auto clip_id = p.tracks()[0].clips[0].id;
    p.add_track_with_source(b, "b");
    const auto buffer = shared(test::ramp(1, 200));
    auto compile = [&] { return audio::compile_graph(p, [&](const std::string&) { return buffer; }); };
    const auto original = render(*compile(), 0, 200, 31);
    p.split_clip(clip_id, 73);
    const auto split = render(*compile(), 0, 200, 17);
    p.set_track_mute(first, true);
    const auto muted = render(*compile(), 0, 200, 23);
    for (int i = 0; i < 200; ++i)
    {
        REQUIRE(split.getSample(0, i) == original.getSample(0, i));
        REQUIRE(muted.getSample(0, i) == buffer->getSample(0, i));
    }
}


TEST_CASE("Volumen y fades llegan al render y cortar conserva su envolvente", "[renderer][tools]")
{
    core::project p("tools");
    const auto source = p.add_source("a.wav", 200, 1).id;
    p.add_track_with_source(source, "a");
    const auto id = p.tracks()[0].clips[0].id;
    const auto buffer = shared(test::ramp(1, 200));
    auto compile = [&] { return audio::compile_graph(p, [&](const std::string&) { return buffer; }); };
    p.set_clip_gain(id, 6);
    p.set_clip_fades(id, 100, 120, true);
    const auto original = render(*compile(), 0, 200, 31);
    REQUIRE(original.getSample(0, 0) == 0);
    REQUIRE(original.getSample(0, 199) == 0);
    p.split_clip(id, 73);
    const auto split = render(*compile(), 0, 200, 17);
    for (int i = 0; i < 200; ++i) REQUIRE(split.getSample(0, i) == original.getSample(0, i));
}
