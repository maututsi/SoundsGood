#include <catch2/catch_approx.hpp>
#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers_string.hpp>

#include "api/engine_api.h"
#include "audio/audio_engine.h"
#include "audio/engine_error.h"
#include "audio/playback/playback_graph.h"
#include "test_signals.h"

using namespace soundsgood;
using Catch::Matchers::ContainsSubstring;

namespace
{
    std::string make_wav(const juce::File& dir, const juce::String& name, int length)
    {
        const auto file = dir.getChildFile(name);
        test::write_audio(file, test::sine(2, length, 440, 48000), 48000, test::file_format::wav, 16);
        return file.getFullPathName().toStdString();
    }
}

TEST_CASE("Abrir, editar, guardar, cerrar y volver a abrir", "[persistence][api]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Demo.sgproj").getFullPathName().toStdString();
    const auto wav = make_wav(dir.path, "voz.wav", 48000);
    api::engine engine;

    // Un proyecto sin project.json abre vacío y sin cambios pendientes.
    const auto opened = engine.open_project("p1", folder);
    REQUIRE(opened.tracks.empty());
    REQUIRE_FALSE(opened.dirty);

    auto imported = engine.add_import("p1", api::engine::prepare_import(folder, wav));
    REQUIRE(imported.dirty);
    const auto clip = imported.tracks[0].clips[0].id;
    engine.execute("p1", core::split_clip{clip, 20000});
    const auto muted = engine.execute("p1", core::set_track_mute{imported.tracks[0].id, true});
    REQUIRE(muted.dirty);

    const auto saved = engine.save_project("p1");
    REQUIRE_FALSE(saved.dirty);
    REQUIRE(juce::File(folder).getChildFile("project.json").existsAsFile());

    engine.close_project("p1");
    REQUIRE_FALSE(engine.is_open("p1"));
    REQUIRE_THROWS_AS(engine.project("p1"), engine_error);

    const auto reopened = engine.open_project("p1", folder);
    REQUIRE(reopened.tracks.size() == 1);
    REQUIRE(reopened.tracks[0].muted);
    REQUIRE(reopened.tracks[0].clips.size() == 2);
    REQUIRE(reopened.tracks[0].clips[1].timeline_start == 20000);
    REQUIRE(reopened.sources[0].file_name == "voz.wav");
    REQUIRE(reopened.length == 48000);
    REQUIRE_FALSE(reopened.dirty);
    REQUIRE(reopened.missing_files.empty());
    // El historial no se guarda: empieza limpio.
    REQUIRE_FALSE(reopened.can_undo);

    // El audio se volvió a decodificar: hay picos que calcular.
    REQUIRE(engine.source("p1", reopened.sources[0].id)->getNumSamples() == 48000);
}

TEST_CASE("Deshacer y rehacer también marcan cambios sin guardar", "[persistence]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Demo.sgproj").getFullPathName().toStdString();
    audio::audio_engine engine;
    engine.open_project("p1", folder);
    engine.execute("p1", core::add_track{"A"});
    engine.save_project("p1");
    REQUIRE_FALSE(engine.dirty("p1"));

    engine.undo("p1");
    REQUIRE(engine.dirty("p1"));
    engine.save_project("p1");
    engine.redo("p1");
    REQUIRE(engine.dirty("p1"));
}

TEST_CASE("Guardar en otra carpeta sigue al proyecto renombrado", "[persistence]")
{
    test::temp_dir dir;
    const auto before = dir.path.getChildFile("Viejo.sgproj");
    const auto after = dir.path.getChildFile("Nuevo.sgproj");
    audio::audio_engine engine;
    engine.open_project("p1", before.getFullPathName().toStdString());
    engine.execute("p1", core::add_track{"A"});

    engine.save_project("p1", after.getFullPathName().toStdString());
    REQUIRE(after.getChildFile("project.json").existsAsFile());
    REQUIRE(engine.project_folder("p1") == after.getFullPathName().toStdString());
    REQUIRE_FALSE(before.getChildFile("project.json").exists());
}

TEST_CASE("Si falta un audio, el proyecto abre y avisa qué archivo falta", "[persistence]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Demo.sgproj");
    const auto path = folder.getFullPathName().toStdString();
    {
        api::engine engine;
        engine.open_project("p1", path);
        engine.add_import("p1", api::engine::prepare_import(path, make_wav(dir.path, "voz.wav", 4800)));
        engine.add_import("p1", api::engine::prepare_import(path, make_wav(dir.path, "música.wav", 9600)));
        engine.save_project("p1");
    }
    REQUIRE(folder.getChildFile("audio/voz.wav").deleteFile());

    api::engine engine;
    const auto state = engine.open_project("p1", path);
    REQUIRE(state.tracks.size() == 2);
    REQUIRE(state.missing_files == std::vector<std::string>{"voz.wav"});
    // Se puede seguir editando y reproduciendo (el clip sin audio queda en silencio).
    const auto edited = engine.execute("p1", core::set_track_mute{state.tracks[1].id, true});
    REQUIRE(edited.tracks[1].muted);
    engine.set_active_project("p1");
    REQUIRE(engine.play().playing);
}

TEST_CASE("Un project.json dañado da un error claro al abrir", "[persistence]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Demo.sgproj");
    folder.createDirectory();
    folder.getChildFile("project.json").replaceWithText("{ roto");

    audio::audio_engine engine;
    REQUIRE_THROWS_WITH(engine.open_project("p1", folder.getFullPathName().toStdString()),
                        ContainsSubstring("El archivo project.json está dañado"));
    REQUIRE_FALSE(engine.is_open("p1"));
}

TEST_CASE("Cerrar el proyecto que suena detiene la reproducción", "[persistence]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Demo.sgproj").getFullPathName().toStdString();
    api::engine engine;
    engine.open_project("p1", folder);
    engine.add_import("p1", api::engine::prepare_import(folder, make_wav(dir.path, "voz.wav", 48000)));
    engine.set_active_project("p1");
    engine.play();

    engine.close_project("p1");
    const auto transport = engine.transport();
    REQUIRE_FALSE(transport.playing);
    REQUIRE(transport.length == 0);
    REQUIRE(transport.project_id.empty());
    REQUIRE(engine.open_projects().empty());
}

TEST_CASE("Cada proyecto recuerda dónde quedó su cursor", "[persistence][tabs]")
{
    test::temp_dir dir;
    const auto a = dir.path.getChildFile("A.sgproj").getFullPathName().toStdString();
    const auto b = dir.path.getChildFile("B.sgproj").getFullPathName().toStdString();
    api::engine engine;
    engine.open_project("a", a);
    engine.open_project("b", b);
    engine.add_import("a", api::engine::prepare_import(a, make_wav(dir.path, "uno.wav", 96000)));
    engine.add_import("b", api::engine::prepare_import(b, make_wav(dir.path, "dos.wav", 48000)));

    engine.set_active_project("a");
    engine.seek(1.5);
    engine.set_active_project("b");
    REQUIRE(engine.transport().position == 0);
    REQUIRE(engine.transport().length == 48000);
    engine.seek(0.25);

    engine.set_active_project("a");
    REQUIRE(engine.transport().position == 72000);
    REQUIRE(engine.transport().length == 96000);
    engine.set_active_project("b");
    REQUIRE(engine.transport().position == 12000);
}

TEST_CASE("Los picos de la mezcla siguen al audio y a las pistas silenciadas", "[persistence][peaks]")
{
    test::temp_dir dir;
    const auto folder = dir.path.getChildFile("Demo.sgproj").getFullPathName().toStdString();
    api::engine engine;
    engine.open_project("p1", folder);

    // Proyecto vacío: todas las barras en cero.
    REQUIRE(api::engine::compute_mix_peaks(engine.mix("p1"), 10) == std::vector<float>(10, 0.0f));

    // Un seno de amplitud 0.5 de medio segundo y, al final del segundo, un clip
    // de un sample (el primero del seno, que vale 0): la segunda mitad es silencio.
    const auto state = engine.add_import("p1", api::engine::prepare_import(folder, make_wav(dir.path, "voz.wav", 24000)));
    const auto track = state.tracks[0].id;
    engine.execute("p1", core::add_clip{track, state.sources[0].id, 47999, 0, 1});
    const auto peaks = api::engine::compute_mix_peaks(engine.mix("p1"), 4);
    REQUIRE(peaks.size() == 4);
    REQUIRE(peaks[0] == Catch::Approx(0.5).margin(0.01));
    REQUIRE(peaks[1] == Catch::Approx(0.5).margin(0.01));
    REQUIRE(peaks[2] < 0.01f);
    REQUIRE(peaks[3] < 0.01f);

    // Silenciada, la pista no aporta a la mezcla.
    engine.execute("p1", core::set_track_mute{track, true});
    REQUIRE(api::engine::compute_mix_peaks(engine.mix("p1"), 4) == std::vector<float>(4, 0.0f));
}
