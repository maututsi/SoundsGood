#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers_string.hpp>

#include "audio/audio_engine.h"
#include "audio/engine_error.h"
#include "core/commands/command_history.h"
#include "test_signals.h"

using namespace soundsgood;
using Catch::Matchers::ContainsSubstring;

namespace
{
    juce::File make_wav(const juce::File& dir, const juce::String& name, int length)
    {
        const auto file = dir.getChildFile(name);
        test::write_audio(file, test::sine(2, length, 440, 48000), 48000, test::file_format::wav, 16);
        return file;
    }

    std::string path_of(const juce::File& file) { return file.getFullPathName().toStdString(); }

    const core::clip& only_clip(const core::project& model, std::size_t track = 0)
    {
        REQUIRE(model.tracks().size() > track);
        REQUIRE(model.tracks()[track].clips.size() == 1);
        return model.tracks()[track].clips.front();
    }

    /** Pega como lo hace el addon: preparar, procesar (hilo de trabajo) y terminar. */
    const core::project& paste(audio::audio_engine& engine, const std::string& project_id,
                               const std::string& track_id, const std::string& track_name, std::int64_t at)
    {
        auto job = engine.begin_paste(project_id, track_id, track_name, at);
        audio::audio_engine::process_paste(*job);
        return engine.finish_paste(*job);
    }
}

TEST_CASE("paste_clip copia el clip con sus ajustes y un id nuevo", "[paste]")
{
    core::project model("p");
    const auto source = model.add_source("voz.wav", 48000, 2).id;
    const auto track = model.add_track_with_source(source, "Voz").id;
    const auto original = model.tracks()[0].clips[0].id;
    model.set_clip_gain(original, -6);
    model.set_clip_fades(original, 100, 200, true);
    model.split_clip(original, 24000);
    const auto right = model.tracks()[0].clips[1];

    const auto& pasted = model.paste_clip(track, 96000, right);

    REQUIRE(pasted.id != right.id);
    REQUIRE(pasted.timeline_start == 96000);
    REQUIRE(pasted.source_id == source);
    REQUIRE(pasted.source_start == right.source_start);
    REQUIRE(pasted.length() == right.length());
    REQUIRE(pasted.gain_db == -6);
    REQUIRE(pasted.fade_out == 200);
    REQUIRE(pasted.envelope_offset == right.envelope_offset);
    REQUIRE(model.tracks()[0].clips.size() == 3);
}

TEST_CASE("paste_clip con fuente nueva la registra; deshacer quita pista, fuente y clip", "[paste]")
{
    core::project from("a");
    const auto source = from.add_source("voz.wav", 48000, 2);
    from.add_track_with_source(source.id, "Voz");
    const auto clip = from.tracks()[0].clips[0];

    core::project model("b");
    core::command_history history;
    history.execute(model, core::paste_clip{"", "Pista 1", 1000, clip, core::source_info{"", "voz (2).wav", 48000, 2}});

    REQUIRE(model.tracks().size() == 1);
    REQUIRE(model.tracks()[0].name == "Pista 1");
    REQUIRE(model.sources().size() == 1);
    REQUIRE(model.sources()[0].file_name == "voz (2).wav");
    REQUIRE(only_clip(model).source_id == model.sources()[0].id);
    REQUIRE(only_clip(model).timeline_start == 1000);

    history.undo(model);
    REQUIRE(model.tracks().empty());
    REQUIRE(model.sources().empty());
    history.redo(model);
    REQUIRE(model.tracks().size() == 1);

    // Un clip que no cabe en la fuente no se pega y el proyecto no cambia.
    auto too_long = clip;
    too_long.source_end = 96000;
    const auto before = model;
    REQUIRE_THROWS(history.execute(model, core::paste_clip{"", "Pista 2", 0, too_long,
                                                           core::source_info{"", "x.wav", 48000, 2}}));
    REQUIRE(model == before);
}

TEST_CASE("Copiar un clip y pegarlo en otro proyecto copia su audio una sola vez", "[paste][engine]")
{
    test::temp_dir dir;
    const auto wav = make_wav(dir.path, "voz.wav", 48000);
    const auto first = dir.path.getChildFile("Uno.sgproj");
    const auto second = dir.path.getChildFile("Dos.sgproj");
    audio::audio_engine engine(dir.path.getChildFile("tomas"));

    engine.open_project("a", path_of(first));
    engine.add_import("a", audio::audio_engine::prepare_import(path_of(first), path_of(wav)));
    const auto original = engine.project("a").tracks()[0].clips[0].id;
    engine.execute("a", core::set_clip_gain{original, -3});
    engine.open_project("b", path_of(second));

    REQUIRE_FALSE(engine.has_copied_clip());
    REQUIRE_THROWS_WITH(engine.begin_paste("b", "", "Pista 1", 0), ContainsSubstring("No hay ningún clip copiado"));

    engine.copy_clip("a", original);
    const auto& pasted = paste(engine, "b", "", "Pista 1", 4800);

    REQUIRE(pasted.sources().size() == 1);
    REQUIRE(second.getChildFile("audio/voz.wav").existsAsFile());
    REQUIRE(only_clip(pasted).gain_db == -3);
    REQUIRE(only_clip(pasted).timeline_start == 4800);
    REQUIRE(pasted.length() == 4800 + 48000);
    REQUIRE(engine.history("b").can_undo());
    REQUIRE(engine.dirty("b"));
    // Suena: la mezcla del proyecto destino tiene el audio pegado.
    REQUIRE(engine.source_buffer("b", pasted.sources()[0].id)->getNumSamples() == 48000);
    REQUIRE(engine.mix_graph("b")->length == 4800 + 48000);

    // Pegar otra vez no vuelve a copiar el archivo.
    const auto track = pasted.tracks()[0].id;
    const auto& twice = paste(engine, "b", track, "", 96000);
    REQUIRE(twice.sources().size() == 1);
    REQUIRE(twice.tracks()[0].clips.size() == 2);
    REQUIRE_FALSE(second.getChildFile("audio/voz (2).wav").exists());

    // En el mismo proyecto se usa la misma fuente.
    const auto& same = paste(engine, "a", engine.project("a").tracks()[0].id, "", 48000);
    REQUIRE(same.sources().size() == 1);
    REQUIRE(same.tracks()[0].clips.size() == 2);
}

TEST_CASE("Se puede pegar después de cerrar el proyecto de origen", "[paste][engine]")
{
    test::temp_dir dir;
    const auto wav = make_wav(dir.path, "voz.wav", 24000);
    const auto first = dir.path.getChildFile("Uno.sgproj");
    const auto second = dir.path.getChildFile("Dos.sgproj");
    audio::audio_engine engine(dir.path.getChildFile("tomas"));

    engine.open_project("a", path_of(first));
    engine.add_import("a", audio::audio_engine::prepare_import(path_of(first), path_of(wav)));
    engine.copy_clip("a", engine.project("a").tracks()[0].clips[0].id);
    engine.close_project("a");

    engine.open_project("b", path_of(second));
    REQUIRE(second.getChildFile("audio").createDirectory());
    make_wav(second.getChildFile("audio"), "voz.wav", 10); // otro archivo con el mismo nombre
    const auto& pasted = paste(engine, "b", "", "Pista 1", 0);

    REQUIRE(pasted.sources()[0].file_name == "voz (2).wav");
    REQUIRE(only_clip(pasted).length() == 24000);
}

TEST_CASE("Si falta el audio del clip copiado, pegar falla sin cambiar el proyecto", "[paste][engine]")
{
    test::temp_dir dir;
    const auto wav = make_wav(dir.path, "voz.wav", 24000);
    const auto first = dir.path.getChildFile("Uno.sgproj");
    audio::audio_engine engine(dir.path.getChildFile("tomas"));

    engine.open_project("a", path_of(first));
    engine.add_import("a", audio::audio_engine::prepare_import(path_of(first), path_of(wav)));
    engine.copy_clip("a", engine.project("a").tracks()[0].clips[0].id);
    REQUIRE_THROWS_WITH(engine.copy_clip("a", "clp-999"), ContainsSubstring("No se encontró el clip"));
    engine.close_project("a");
    REQUIRE(first.getChildFile("audio/voz.wav").deleteFile());

    engine.open_project("b", path_of(dir.path.getChildFile("Dos.sgproj")));
    auto job = engine.begin_paste("b", "", "Pista 1", 0);
    REQUIRE_THROWS_AS(audio::audio_engine::process_paste(*job), engine_error);
    REQUIRE(engine.project("b").tracks().empty());
    REQUIRE_FALSE(engine.history("b").can_undo());
}
