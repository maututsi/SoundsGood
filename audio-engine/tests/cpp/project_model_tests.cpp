#include <catch2/catch_test_macros.hpp>

#include "core/model/project.h"

using soundsgood::core::project;

TEST_CASE("Una fuente nueva se agrega como pista con un clip que la ocupa toda", "[model]")
{
    project p("demo");
    const auto& source = p.add_source("voz.wav", 48000, 1);
    const auto& track = p.add_track_with_source(source.id, "voz.wav");

    REQUIRE(track.name == "voz.wav");
    REQUIRE(track.clips.size() == 1);
    REQUIRE(track.clips[0].source_id == source.id);
    REQUIRE(track.clips[0].timeline_start == 0);
    REQUIRE(track.clips[0].length() == 48000);
    REQUIRE(p.length() == 48000);
}

TEST_CASE("La duración del proyecto es el final del clip más tardío", "[model]")
{
    project p("demo");
    p.add_track_with_source(p.add_source("a.wav", 1000, 2).id, "a");
    p.add_track_with_source(p.add_source("b.wav", 3000, 2).id, "b");

    REQUIRE(p.length() == 3000);
    REQUIRE(p.tracks().size() == 2);
}

TEST_CASE("Los ids no se repiten", "[model]")
{
    project p("demo");
    const auto first = p.add_source("a.wav", 10, 1).id;
    const auto second = p.add_source("a.wav", 10, 1).id;
    REQUIRE(first != second);
    REQUIRE(p.add_track_with_source(first, "a").id != p.add_track_with_source(second, "b").id);
}

TEST_CASE("Datos inválidos se rechazan", "[model]")
{
    project p("demo");
    REQUIRE_THROWS(p.add_source("vacio.wav", 0, 1));
    REQUIRE_THROWS(p.add_source("surround.wav", 10, 6));
    REQUIRE_THROWS(p.add_track_with_source("no-existe", "x"));
    REQUIRE(p.length() == 0);
}
