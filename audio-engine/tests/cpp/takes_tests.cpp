#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers_string.hpp>

#include <chrono>
#include <thread>

#include "api/engine_api.h"
#include "audio/audio_engine.h"
#include "audio/engine_error.h"
#include "test_signals.h"

using namespace soundsgood;
using Catch::Matchers::ContainsSubstring;

namespace
{
    /** Graba unos milisegundos con la entrada simulada. */
    audio::take record(audio::audio_engine& engine, int milliseconds = 250)
    {
        const auto info = engine.start_recording(true);
        REQUIRE(info.simulated);
        std::this_thread::sleep_for(std::chrono::milliseconds(milliseconds));
        return engine.stop_recording();
    }
}

TEST_CASE("stopRecording deja una toma pendiente en la carpeta de tomas", "[takes]")
{
    test::temp_dir dir;
    const auto takes = dir.path.getChildFile("tomas");
    audio::audio_engine engine(takes);

    const auto take = record(engine);
    REQUIRE(take.length > 0);
    REQUIRE(take.sample_rate == 48000);
    REQUIRE(take.channels == 1);
    REQUIRE(take.file.existsAsFile());
    REQUIRE(take.file.isAChildOf(takes));
    REQUIRE(engine.find_take(take.id).file == take.file);
    REQUIRE_FALSE(engine.recording().recording());

    // Una segunda toma no pisa la primera.
    const auto second = record(engine, 100);
    REQUIRE(second.id != take.id);
    REQUIRE(second.file != take.file);
    REQUIRE(take.file.existsAsFile());
}

TEST_CASE("No se puede grabar dos veces a la vez ni detener sin grabar", "[takes]")
{
    test::temp_dir dir;
    audio::audio_engine engine(dir.path.getChildFile("tomas"));

    REQUIRE_THROWS_AS(engine.stop_recording(), engine_error);
    engine.start_recording(true);
    REQUIRE_THROWS_WITH(engine.start_recording(true), ContainsSubstring("Ya se está grabando"));
    std::this_thread::sleep_for(std::chrono::milliseconds(50));
    engine.stop_recording();
}

TEST_CASE("discardTake borra el archivo de la toma", "[takes]")
{
    test::temp_dir dir;
    audio::audio_engine engine(dir.path.getChildFile("tomas"));
    const auto take = record(engine);

    engine.discard_take(take.id);
    REQUIRE_FALSE(take.file.exists());
    REQUIRE_THROWS_AS(engine.find_take(take.id), engine_error);
    // Descartar otra vez no falla.
    engine.discard_take(take.id);
}

TEST_CASE("commitTake mueve la toma a audio/ y agrega una pista", "[takes][api]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Demo.sgproj");
    audio::audio_engine engine(dir.path.getChildFile("tomas"));
    engine.open_project("p1", folder.getFullPathName().toStdString());

    const auto take = record(engine);
    const auto path = engine.claim_take(take.id);
    REQUIRE_THROWS_AS(engine.find_take(take.id), engine_error);

    auto prepared = audio::audio_engine::prepare_take(folder.getFullPathName().toStdString(),
                                                      path.getFullPathName().toStdString());
    REQUIRE(prepared.file_name == "Grabación.wav");
    REQUIRE(prepared.track_name == "Grabación");
    REQUIRE(prepared.audio.length == take.length); // misma frecuencia: mismos samples
    REQUIRE_FALSE(path.exists());
    REQUIRE(folder.getChildFile(juce::String::fromUTF8("audio/Grabación.wav")).existsAsFile());

    const auto& project = engine.add_import("p1", std::move(prepared));
    REQUIRE(project.tracks().size() == 1);
    REQUIRE(project.tracks()[0].name == "Grabación");
    REQUIRE(project.length() == take.length);

    // La siguiente toma no pisa la anterior.
    const auto second = record(engine, 100);
    const auto next = audio::audio_engine::prepare_take(folder.getFullPathName().toStdString(),
                                                        engine.claim_take(second.id).getFullPathName().toStdString());
    REQUIRE(next.file_name == "Grabación (2).wav");
}

TEST_CASE("Las tomas sin usar se borran al cerrar el motor", "[takes]")
{
    test::temp_dir dir;
    const auto takes = dir.path.getChildFile("tomas");
    juce::File pending;
    {
        audio::audio_engine engine(takes);
        pending = record(engine, 100).file;
        REQUIRE(pending.existsAsFile());
    }
    REQUIRE_FALSE(pending.exists());
    REQUIRE_FALSE(takes.exists());
}

TEST_CASE("La fachada api: grabar, escuchar la toma y usarla", "[takes][api]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Demo.sgproj").getFullPathName().toStdString();
    api::engine engine;
    engine.open_project("p1", folder);

    REQUIRE_FALSE(engine.recording_snapshot().recording);
    const auto input = engine.start_recording(true);
    REQUIRE(input.simulated);
    std::this_thread::sleep_for(std::chrono::milliseconds(250));
    const auto during = engine.recording_snapshot();
    REQUIRE(during.recording);
    REQUIRE(during.position > 0);
    REQUIRE(during.level > 0.0f);
    const auto take = engine.stop_recording();
    REQUIRE_FALSE(engine.recording_snapshot().recording);

    // ¿Suena bien? La vista previa de la toma.
    auto audio = api::engine::decode_preview(engine.take_path(take.id));
    const auto preview = engine.set_preview(audio);
    REQUIRE(preview.length == take.length);
    REQUIRE_FALSE(preview.playing);
    REQUIRE(engine.preview_play().playing);
    REQUIRE(engine.preview_seek(0.1).position == 4800);
    REQUIRE_FALSE(engine.preview_pause().playing);
    REQUIRE(engine.preview_stop().length == 0);

    // Usar.
    auto prepared = api::engine::prepare_take(folder, engine.claim_take(take.id));
    const auto state = engine.add_import("p1", prepared);
    REQUIRE(state.tracks.size() == 1);
    REQUIRE(state.tracks[0].name == "Grabación");
    REQUIRE(state.sources[0].file_name == "Grabación.wav");
}
