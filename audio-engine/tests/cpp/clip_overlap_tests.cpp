#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers_string.hpp>

#include "core/commands/command_history.h"
#include "core/model/project.h"

using namespace soundsgood;
using Catch::Matchers::ContainsSubstring;

namespace
{
    /** Una pista con dos clips de 1000 samples: [0, 1000) y [3000, 4000). */
    struct two_clips
    {
        core::project p{"p1"};
        std::string track, source, a, b;

        two_clips()
        {
            source = p.add_source("voz.wav", 10000, 1).id;
            track = p.add_track("Pista 1").id;
            a = p.add_clip(track, source, 0, 0, 1000).id;
            b = p.add_clip(track, source, 3000, 0, 1000).id;
        }

        const core::clip& clip(const std::string& id) const
        {
            for (const auto& t : p.tracks())
                for (const auto& c : t.clips)
                    if (c.id == id) return c;
            FAIL("No existe el clip " << id);
            throw;
        }
    };
}

TEST_CASE("free_start: el lugar libre más cercano a donde se pide", "[overlap]")
{
    two_clips f;
    // Libre: se queda donde se pide.
    REQUIRE(f.p.free_start(f.track, 1500, 1000) == 1500);
    REQUIRE(f.p.free_start(f.track, 5000, 1000) == 5000);
    // Encima del primero: el hueco [1000, 3000) es el más cercano.
    REQUIRE(f.p.free_start(f.track, 400, 1000) == 1000);
    // Encima del segundo, más cerca de su final: después de él.
    REQUIRE(f.p.free_start(f.track, 3800, 1000) == 4000);
    // Más cerca de su inicio: antes de él, si cabe en el hueco.
    REQUIRE(f.p.free_start(f.track, 2900, 1000) == 2000);
    // Un clip que no cabe en el hueco de en medio se va al final.
    REQUIRE(f.p.free_start(f.track, 1000, 2500) == 4000);
    // Ignorando el clip que se mueve, su propio lugar está libre.
    REQUIRE(f.p.free_start(f.track, 3000, 1000, f.b) == 3000);
    REQUIRE(f.p.free_start(f.track, -50, 500) == 1000);
}

TEST_CASE("Mover un clip encima de otro lo acomoda en el hueco más cercano", "[overlap]")
{
    two_clips f;
    f.p.move_clip(f.b, f.track, 500);
    REQUIRE(f.clip(f.b).timeline_start == 1000);

    // A otra pista también: no se encima con lo que ya hay ahí.
    const auto other = f.p.add_track("Pista 2").id;
    const auto c = f.p.add_clip(other, f.source, 0, 0, 2000).id;
    f.p.move_clip(f.a, other, 1500);
    REQUIRE(f.clip(f.a).timeline_start == 2000);
    REQUIRE(f.clip(c).timeline_start == 0);
}

TEST_CASE("Agregar o pegar sobre un clip lo pone en el hueco libre", "[overlap]")
{
    two_clips f;
    const auto& added = f.p.add_clip(f.track, f.source, 3500, 0, 500);
    REQUIRE(added.timeline_start == 4000);

    auto copy = f.clip(f.a);
    const auto& pasted = f.p.paste_clip(f.track, 200, copy);
    REQUIRE(pasted.timeline_start == 1000);
}

TEST_CASE("Hacer un clip más lento no puede encimarlo con el siguiente", "[overlap]")
{
    two_clips f;
    // 1000 samples a 0.5x son 2000: llega a 2000, antes del segundo clip (3000).
    f.p.set_clip_speed(f.a, 0.5);
    REQUIRE(f.clip(f.a).timeline_end() == 2000);
    f.p.set_clip_speed(f.a, 1);

    // Con el segundo en 1500, a 0.5x se encimaría: se rechaza y no cambia nada.
    f.p.move_clip(f.b, f.track, 1500);
    REQUIRE(f.clip(f.b).timeline_start == 1500);
    REQUIRE_THROWS_WITH(f.p.set_clip_speed(f.a, 0.5), ContainsSubstring("encimar"));
    REQUIRE(f.clip(f.a).speed == 1);
    REQUIRE(f.clip(f.a).timeline_end() == 1000);
    // Un poco más lento sí cabe (1333 samples, antes de 1500).
    f.p.set_clip_speed(f.a, 0.75);
    REQUIRE(f.clip(f.a).timeline_end() <= 1500);
}

TEST_CASE("En el historial, mover encima de otro se acomoda y se deshace", "[overlap]")
{
    two_clips f;
    core::command_history history;
    history.execute(f.p, core::move_clip{f.b, f.track, 0});
    REQUIRE(f.clip(f.b).timeline_start == 1000);
    history.undo(f.p);
    REQUIRE(f.clip(f.b).timeline_start == 3000);
}
