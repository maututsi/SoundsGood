#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers_string.hpp>

#include "api/engine_api.h"
#include "audio/audio_engine.h"
#include "audio/engine_error.h"
#include "test_signals.h"

using namespace soundsgood;
using Catch::Matchers::ContainsSubstring;

namespace
{
    juce::File make_wav(const juce::File& dir, const juce::String& name, int length, double rate = 48000)
    {
        const auto file = dir.getChildFile(name);
        test::write_audio(file, test::sine(2, length, 440, rate), rate, test::file_format::wav, 16);
        return file;
    }
}

TEST_CASE("Importar copia el archivo a audio/ sin pisar otro con el mismo nombre", "[import]")
{
    test::temp_dir dir;
    const auto project = dir.path.getChildFile("Demo.sgproj");
    const auto wav = make_wav(dir.path, "entrevista.wav", 4800);

    const auto first = audio::audio_engine::prepare_import(project.getFullPathName().toStdString(), wav.getFullPathName().toStdString());
    const auto second = audio::audio_engine::prepare_import(project.getFullPathName().toStdString(), wav.getFullPathName().toStdString());

    REQUIRE(first.file_name == "entrevista.wav");
    REQUIRE(second.file_name == "entrevista (2).wav");
    REQUIRE(first.track_name == "entrevista.wav");
    REQUIRE(project.getChildFile("audio/entrevista.wav").existsAsFile());
    REQUIRE(project.getChildFile("audio/entrevista (2).wav").existsAsFile());
    REQUIRE(first.audio.length == 4800);
}

TEST_CASE("Un archivo que no es audio no se copia al proyecto", "[import]")
{
    test::temp_dir dir;
    const auto project = dir.path.getChildFile("Demo.sgproj");
    const auto text = dir.path.getChildFile("notas.mp3");
    text.replaceWithText("hola");

    REQUIRE_THROWS_AS(audio::audio_engine::prepare_import(project.getFullPathName().toStdString(), text.getFullPathName().toStdString()),
                      engine_error);
    REQUIRE_FALSE(project.getChildFile("audio/notas.mp3").exists());
}

TEST_CASE("La fachada api: abrir, importar, reproducir y picos", "[import][api]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Demo.sgproj").getFullPathName().toStdString();
    const auto wav = make_wav(dir.path, "voz.wav", 24000);
    api::engine engine;

    const auto opened = engine.open_project("p1", folder);
    REQUIRE(opened.tracks.empty());
    REQUIRE(opened.sample_rate == 48000);
    REQUIRE(engine.open_project("p1", folder).id == "p1"); // abrir dos veces no duplica

    const auto import = api::engine::prepare_import(engine.project_folder("p1"), wav.getFullPathName().toStdString());
    const auto state = engine.add_import("p1", import);

    REQUIRE(state.length == 24000);
    REQUIRE(state.tracks.size() == 1);
    REQUIRE(state.tracks[0].name == "voz.wav");
    REQUIRE(state.tracks[0].clips[0].length == 24000);
    REQUIRE(state.sources[0].file_name == "voz.wav");

    engine.set_active_project("p1");
    REQUIRE(engine.transport().length == 24000);
    REQUIRE(engine.transport().project_id == "p1");
    REQUIRE(engine.seek(0.25).position == 12000);

    const auto peaks = api::engine::compute_peaks(engine.source("p1", state.sources[0].id), 1000);
    REQUIRE(peaks.size() == 48); // 24 bloques × (mín, máx)
}

TEST_CASE("Pedir un proyecto que no está abierto da un error claro", "[import][api]")
{
    api::engine engine;
    REQUIRE_THROWS_WITH(engine.set_active_project("nada"), ContainsSubstring("no está abierto"));
}

TEST_CASE("Cambiar de proyecto activo pausa y regresa el cursor al inicio", "[import][api]")
{
    test::temp_dir dir;
    api::engine engine;
    const auto wav = make_wav(dir.path, "a.wav", 9600);
    for (const char* id : {"p1", "p2"})
    {
        const auto folder = dir.path.getChildFile(id).getFullPathName().toStdString();
        engine.open_project(id, folder);
        engine.add_import(id, api::engine::prepare_import(folder, wav.getFullPathName().toStdString()));
    }

    engine.set_active_project("p1");
    engine.seek(0.1);
    engine.play();
    engine.set_active_project("p2");

    const auto state = engine.transport();
    REQUIRE(state.project_id == "p2");
    REQUIRE_FALSE(state.playing);
    REQUIRE(state.position == 0);
}


TEST_CASE("Las ediciones publican el graph activo y mantienen historiales independientes", "[editing][api]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Edit.sgproj").getFullPathName().toStdString();
    const auto wav = make_wav(dir.path, "edit.wav", 200);
    audio::audio_engine engine;
    engine.open_project("a", folder);
    engine.add_import("a", audio::audio_engine::prepare_import(folder, wav.getFullPathName().toStdString()));
    engine.open_project("b", folder);
    engine.set_active_project("a");
    const auto track_id = engine.project("a").tracks()[0].id;
    const auto clip_id = engine.project("a").tracks()[0].clips[0].id;
    engine.execute("a", core::split_clip{clip_id, 73});
    REQUIRE(engine.project("a").tracks()[0].clips.size() == 2);
    REQUIRE(engine.history("a").can_undo());
    REQUIRE_FALSE(engine.history("b").can_undo());
    engine.execute("a", core::move_clip{clip_id, track_id, 300});
    REQUIRE(engine.playback().snapshot().length == 373);
    engine.undo("a");
    REQUIRE(engine.playback().snapshot().length == 200);
    engine.redo("a");
    REQUIRE(engine.playback().snapshot().length == 373);
    engine.execute("b", core::add_track{"Inactiva"});
    REQUIRE(engine.playback().snapshot().length == 373);
    engine.execute("a", core::set_track_mute{track_id, true});
    engine.playback().seek(0);
    engine.playback().play();
    juce::AudioBuffer<float> out(2, 32);
    out.clear();
    engine.playback().getNextAudioBlock(juce::AudioSourceChannelInfo(&out, 0, 32));
    REQUIRE(out.getMagnitude(0, 32) == 0.0f);
    engine.undo("a");
    engine.playback().seek(0);
    engine.playback().getNextAudioBlock(juce::AudioSourceChannelInfo(&out, 0, 32));
    REQUIRE(engine.project("a").tracks()[0].muted == false);
    engine.playback().seek(80);
    engine.playback().getNextAudioBlock(juce::AudioSourceChannelInfo(&out, 0, 32));
    REQUIRE(out.getMagnitude(0, 32) > 0.0f);
    engine.add_import("a", audio::audio_engine::prepare_import(folder, wav.getFullPathName().toStdString()));
    REQUIRE_FALSE(engine.history("a").can_undo());
    REQUIRE_FALSE(engine.history("a").can_redo());
}
