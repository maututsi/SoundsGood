#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers_string.hpp>

#include "core/serialization/project_serializer.h"

#include <stdexcept>
#include <string>

using namespace soundsgood;
using Catch::Matchers::ContainsSubstring;

namespace
{
    /** Un proyecto con varias pistas, cortes, silencio y una pista vacía. */
    core::project sample_project()
    {
        core::project p("p1");
        const auto voice = p.add_source("voz con acentos ñ.wav", 96000, 2).id;
        const auto music = p.add_source("música.flac", 480000, 1).id;
        const auto first = p.add_track_with_source(voice, "Voz").id;
        const auto clip = p.tracks()[0].clips[0].id;
        p.split_clip(clip, 30000);
        // El segundo pedazo más adelante, para que el primero quepa en el sample 500
        // (y más lento) sin encimarse.
        p.move_clip(p.tracks()[0].clips[1].id, first, 50000);
        const auto second = p.add_track("Música de fondo").id;
        p.add_clip(second, music, 1000, 2000, 400000);
        p.set_track_mute(second, true);
        p.add_track("Vacía");
        p.move_clip(clip, first, 500);
        return p;
    }
}

TEST_CASE("Guardar y abrir da el mismo proyecto", "[serializer]")
{
    const auto original = sample_project();
    const auto json = core::to_json(original);
    const auto restored = core::from_json("p1", json);

    REQUIRE(restored == original);
    // Y guardarlo otra vez da exactamente el mismo texto.
    REQUIRE(core::to_json(restored) == json);
}

TEST_CASE("Los ids nuevos no repiten los que ya estaban guardados", "[serializer]")
{
    auto restored = core::from_json("p1", core::to_json(sample_project()));
    const auto& added = restored.add_track("Nueva");

    for (const auto& t : restored.tracks())
    {
        if (&t != &added)
            REQUIRE(t.id != added.id);
        for (const auto& c : t.clips)
            REQUIRE(c.id != added.id);
    }
}

TEST_CASE("Un nextId atrasado se corrige con el mayor id guardado", "[serializer]")
{
    const std::string json = R"({
        "format": "soundsgood-project", "version": 1, "sampleRate": 48000, "nextId": 1,
        "sources": [{ "id": "src-1", "file": "a.wav", "length": 100, "channels": 1 }],
        "tracks": [{ "id": "trk-9", "name": "A", "muted": false,
                     "clips": [{ "id": "clp-4", "source": "src-1", "timelineStart": 0, "sourceStart": 0, "sourceEnd": 100 }] }]
    })";
    auto restored = core::from_json("p1", json);
    REQUIRE(restored.id_counter() == 9);
    REQUIRE(restored.add_track("B").id == "trk-10");
}

TEST_CASE("El formato guarda la versión y posiciones en samples", "[serializer]")
{
    const auto json = core::to_json(sample_project());
    REQUIRE_THAT(json, ContainsSubstring("\"format\": \"soundsgood-project\""));
    REQUIRE_THAT(json, ContainsSubstring("\"version\": 2"));
    REQUIRE_THAT(json, ContainsSubstring("\"sampleRate\": 48000"));
    REQUIRE_THAT(json, ContainsSubstring("\"sourceEnd\": 400000"));
}

TEST_CASE("Posiciones mayores a 32 bits se guardan exactas", "[serializer]")
{
    core::project p("p1");
    const auto source = p.add_source("largo.wav", 100, 1).id;
    const auto track = p.add_track("A").id;
    const std::int64_t far = 5'000'000'000LL; // ~29 horas a 48 kHz
    p.add_clip(track, source, far, 0, 100);

    const auto restored = core::from_json("p1", core::to_json(p));
    REQUIRE(restored.tracks()[0].clips[0].timeline_start == far);
}

TEST_CASE("JSON inválido o con otra forma da un error claro", "[serializer]")
{
    auto error_of = [](const std::string& text) -> std::string {
        try
        {
            core::from_json("p1", text);
        }
        catch (const core::serialization_error& error)
        {
            return error.what();
        }
        return "(sin error)";
    };

    REQUIRE_THAT(error_of("{ esto no es json"), ContainsSubstring("no es JSON válido"));
    REQUIRE_THAT(error_of("[1, 2]"), ContainsSubstring("no es un objeto"));
    REQUIRE_THAT(error_of(R"({ "format": "otra-cosa", "version": 1 })"),
                 ContainsSubstring("no es un proyecto de Sounds Good"));
    REQUIRE_THAT(error_of(R"({ "format": "soundsgood-project", "version": 99 })"),
                 ContainsSubstring("versión más nueva"));
    REQUIRE_THAT(error_of(R"({ "format": "soundsgood-project", "version": 1, "sampleRate": 44100 })"),
                 ContainsSubstring("frecuencia de muestreo"));
    REQUIRE_THAT(error_of(R"({ "format": "soundsgood-project", "version": 1, "sampleRate": 48000, "nextId": 0 })"),
                 ContainsSubstring("falta \"sources\""));
    REQUIRE_THAT(error_of(R"({ "format": "soundsgood-project", "version": 1, "sampleRate": 48000, "nextId": 0,
                               "sources": [{ "id": "src-1", "file": "a.wav", "length": 1.5, "channels": 1 }], "tracks": [] })"),
                 ContainsSubstring("número entero"));
    // Todo empieza con el mismo aviso, para mostrarlo tal cual en la app.
    REQUIRE_THAT(error_of("{"), ContainsSubstring("El archivo project.json está dañado"));
}

TEST_CASE("Un proyecto incoherente no se abre", "[serializer]")
{
    auto error_of = [](const std::string& sources, const std::string& tracks) -> std::string {
        try
        {
            core::from_json("p1", R"({ "format": "soundsgood-project", "version": 1, "sampleRate": 48000, "nextId": 0,
                                       "sources": )" + sources + R"(, "tracks": )" + tracks + "}");
        }
        catch (const core::serialization_error& error)
        {
            return error.what();
        }
        return "(sin error)";
    };
    const std::string one_source = R"([{ "id": "src-1", "file": "a.wav", "length": 100, "channels": 1 }])";

    // Un clip que apunta a una fuente que no existe.
    REQUIRE_THAT(error_of(one_source, R"([{ "id": "trk-1", "name": "A", "muted": false,
        "clips": [{ "id": "clp-1", "source": "src-9", "timelineStart": 0, "sourceStart": 0, "sourceEnd": 10 }] }])"),
                 ContainsSubstring("Rango de clip inválido"));
    // Un clip que se sale de su fuente.
    REQUIRE_THAT(error_of(one_source, R"([{ "id": "trk-1", "name": "A", "muted": false,
        "clips": [{ "id": "clp-1", "source": "src-1", "timelineStart": 0, "sourceStart": 50, "sourceEnd": 200 }] }])"),
                 ContainsSubstring("Rango de clip inválido"));
    // Ids repetidos.
    REQUIRE_THAT(error_of(one_source, R"([{ "id": "src-1", "name": "A", "muted": false, "clips": [] }])"),
                 ContainsSubstring("repetido"));
    // Una fuente sin duración.
    REQUIRE_THAT(error_of(R"([{ "id": "src-1", "file": "a.wav", "length": 0, "channels": 1 }])", "[]"),
                 ContainsSubstring("no tiene duración"));
}


TEST_CASE("Las herramientas y la envolvente cortada sobreviven guardar y abrir", "[serializer][tools]")
{
    auto p = sample_project();
    const auto id = p.tracks()[0].clips[0].id;
    p.set_clip_gain(id, -7.5);
    p.set_clip_fades(id, 10000, 20000, true);
    p.split_clip(id, 10000);
    REQUIRE(core::from_json("p1", core::to_json(p)) == p);
}


namespace
{
    const core::clip& clip_by_id(const core::project& p, const std::string& id)
    {
        for (const auto& t : p.tracks())
            for (const auto& c : t.clips)
                if (c.id == id) return c;
        FAIL("No existe el clip " << id);
        throw std::logic_error("inalcanzable");
    }

    /** project.json versión 2 con un clip; los valores de las herramientas van en el texto. */
    std::string v2_project(const std::string& speed, const std::string& gain,
                           const std::string& echo, const std::string& fade_in)
    {
        return R"({ "format": "soundsgood-project", "version": 2, "sampleRate": 48000, "nextId": 3,
            "sources": [{ "id": "src-1", "file": "a.wav", "length": 1000, "channels": 1 }],
            "tracks": [{ "id": "trk-2", "name": "A", "muted": false,
              "clips": [{ "id": "clp-3", "source": "src-1", "timelineStart": 0, "sourceStart": 0, "sourceEnd": 1000,
                          "speed": )" + speed + R"(, "speedStart": -1, "speedEnd": -1, "gainDb": )" + gain + R"(,
                          "fadeIn": )" + fade_in + R"(, "fadeOut": 0, "smoothFades": false,
                          "envelopeOffset": 0, "envelopeLength": 0,
                          "echo": )" + echo + R"(, "reverb": 0, "effectOffset": 0, "effectLength": 0 }] }] })";
    }

    std::string open_error(const std::string& json)
    {
        try
        {
            core::from_json("p1", json);
        }
        catch (const core::serialization_error& error)
        {
            return error.what();
        }
        return "(sin error)";
    }
}

TEST_CASE("Un project.json versión 1 abre con herramientas neutras y se guarda como versión 2", "[serializer][tools]")
{
    const std::string json = R"({
        "format": "soundsgood-project", "version": 1, "sampleRate": 48000, "nextId": 3,
        "sources": [{ "id": "src-1", "file": "a.wav", "length": 1000, "channels": 1 }],
        "tracks": [{ "id": "trk-2", "name": "A", "muted": false,
                     "clips": [{ "id": "clp-3", "source": "src-1", "timelineStart": 0, "sourceStart": 100, "sourceEnd": 900 }] }]
    })";
    const auto restored = core::from_json("p1", json);
    const auto& c = clip_by_id(restored, "clp-3");

    REQUIRE(c.length() == 800);
    REQUIRE(c.speed == 1);
    REQUIRE(c.gain_db == 0);
    REQUIRE(c.fade_in == 0);
    REQUIRE(c.fade_out == 0);
    REQUIRE_FALSE(c.smooth_fades);
    REQUIRE(c.echo == 0);
    REQUIRE(c.reverb == 0);

    const auto saved = core::to_json(restored);
    REQUIRE_THAT(saved, ContainsSubstring("\"version\": 2"));
    REQUIRE(core::from_json("p1", saved) == restored);
}

TEST_CASE("Velocidad y efectos sobreviven guardar y abrir, también después de cortar", "[serializer][tools]")
{
    auto p = sample_project();
    // El primer pedazo de "Voz": muestras 0–30000 de la fuente, en el sample 500.
    const auto id = p.tracks()[0].clips[0].id;
    p.set_clip_speed(id, 0.75);
    p.set_clip_effects(id, 0.5, 0.25);
    p.set_clip_gain(id, 3);
    const auto& stretched = clip_by_id(p, id);
    REQUIRE(stretched.length() == 40000);
    p.split_clip(id, stretched.timeline_start + 20000);

    const auto json = core::to_json(p);
    const auto restored = core::from_json("p1", json);
    REQUIRE(restored == p);
    REQUIRE(core::to_json(restored) == json);

    const auto& left = clip_by_id(restored, id);
    REQUIRE(left.speed == 0.75);
    REQUIRE(left.echo == 0.5);
    REQUIRE(left.reverb == 0.25);
    REQUIRE(left.gain_db == 3);
    REQUIRE(left.length() == 20000);
}

TEST_CASE("Un project.json versión 2 con herramientas fuera de rango no se abre", "[serializer][tools]")
{
    // Valores neutros: abre.
    REQUIRE(open_error(v2_project("1", "0", "0", "0")) == "(sin error)");

    REQUIRE_THAT(open_error(v2_project("3", "0", "0", "0")), ContainsSubstring("Velocidad inválida"));
    REQUIRE_THAT(open_error(v2_project("1", "30", "0", "0")), ContainsSubstring("Parámetros de clip inválidos"));
    REQUIRE_THAT(open_error(v2_project("1", "0", "1.5", "0")), ContainsSubstring("Parámetros de efectos inválidos"));
    REQUIRE_THAT(open_error(v2_project("1", "0", "0", "2000")), ContainsSubstring("Parámetros de clip inválidos"));
    REQUIRE_THAT(open_error(v2_project("\"rápido\"", "0", "0", "0")), ContainsSubstring("debe ser numérico"));

    // En la versión 2 los campos de las herramientas son obligatorios.
    auto missing = v2_project("1", "0", "0", "0");
    const std::string smooth = "\"smoothFades\": false,";
    missing.erase(missing.find(smooth), smooth.size());
    REQUIRE_THAT(open_error(missing), ContainsSubstring("falta \"smoothFades\""));
}
