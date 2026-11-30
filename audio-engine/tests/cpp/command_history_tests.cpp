#include <catch2/catch_test_macros.hpp>
#include "core/commands/command_history.h"
#include <limits>
#include <set>

using namespace soundsgood::core;

namespace
{
    struct fixture
    {
        project p{"edicion"};
        std::string source = p.add_source("voz.wav", 1000, 2).id;
        std::string first = p.add_track_with_source(source, "Voz").id;
        std::string second = p.add_track("Otra").id;
        std::string clip_id = p.tracks()[0].clips[0].id;
    };
}

TEST_CASE("Cada comando se revierte exactamente y conserva los ids al rehacer", "[commands]")
{
    fixture f;
    const std::vector<edit> operations{
        add_track{"Nueva"}, remove_track{f.first}, set_track_mute{f.first, true},
        add_clip{f.second, f.source, 200, 50, 500}, remove_clip{f.clip_id},
        move_clip{f.clip_id, f.second, 500}, split_clip{f.clip_id, 400}
    };
    for (const auto& op : operations)
    {
        auto p = f.p;
        command c(op);
        c.apply(p);
        const auto edited = p;
        REQUIRE(p != f.p);
        c.revert(p);
        REQUIRE(p == f.p);
        c.apply(p);
        REQUIRE(p == edited);
    }
}

TEST_CASE("Deshacer y rehacer encadenados restauran cada estado", "[commands]")
{
    fixture f;
    command_history h;
    std::vector<project> states{f.p};
    for (const edit& op : std::vector<edit>{split_clip{f.clip_id, 400},
             move_clip{f.clip_id, f.second, 2000}, set_track_mute{f.second, true},
             remove_track{f.first}, remove_clip{f.clip_id}, add_track{"Final"}})
    {
        h.execute(f.p, op);
        states.push_back(f.p);
    }
    for (std::size_t i = states.size() - 1; i > 0; --i)
    {
        REQUIRE(h.can_undo());
        h.undo(f.p);
        REQUIRE(f.p == states[i - 1]);
    }
    REQUIRE_FALSE(h.can_undo());
    h.undo(f.p);
    REQUIRE(f.p == states.front());
    for (std::size_t i = 1; i < states.size(); ++i)
    {
        REQUIRE(h.can_redo());
        h.redo(f.p);
        REQUIRE(f.p == states[i]);
    }
    REQUIRE_FALSE(h.can_redo());
    h.redo(f.p);
    REQUIRE(f.p == states.back());
}

TEST_CASE("Un comando inválido conserva el proyecto y redo; uno nuevo descarta redo", "[commands]")
{
    fixture f;
    command_history h;
    h.execute(f.p, split_clip{f.clip_id, 400});
    h.undo(f.p);
    const auto before = f.p;
    REQUIRE_THROWS(h.execute(f.p, split_clip{f.clip_id, 0}));
    REQUIRE(f.p == before);
    REQUIRE(h.can_redo());
    REQUIRE_FALSE(h.can_undo());
    h.execute(f.p, set_track_mute{f.first, true});
    REQUIRE_FALSE(h.can_redo());
    h.undo(f.p);
    REQUIRE(f.p == before);
    h.clear();
    REQUIRE_FALSE(h.can_redo());
    REQUIRE_FALSE(h.can_undo());
}

TEST_CASE("El corte usa el tiempo absoluto y conserva el rango de la fuente", "[model]")
{
    fixture f;
    f.p.remove_clip(f.clip_id);
    auto id = f.p.add_clip(f.first, f.source, 2000, 100, 800).id;
    f.p.split_clip(id, 2300);
    const auto& clips = f.p.tracks()[0].clips;
    REQUIRE(clips.size() == 2);
    REQUIRE(clips[0].id == id);
    REQUIRE(clips[0].source_start == 100);
    REQUIRE(clips[0].source_end == 400);
    REQUIRE(clips[1].source_start == 400);
    REQUIRE(clips[1].source_end == 800);
    REQUIRE(clips[0].timeline_end() == clips[1].timeline_start);
    REQUIRE(f.p.length() == 2700);
    std::set<std::string> ids;
    for (const auto& s : f.p.sources()) REQUIRE(ids.insert(s.id).second);
    for (const auto& t : f.p.tracks())
    {
        REQUIRE(ids.insert(t.id).second);
        for (const auto& c : t.clips) REQUIRE(ids.insert(c.id).second);
    }
}

TEST_CASE("Rangos inválidos y referencias ausentes no cambian el modelo", "[model]")
{
    fixture f;
    const auto before = f.p;
    const auto max = std::numeric_limits<std::int64_t>::max();
    REQUIRE_THROWS(f.p.add_clip(f.first, f.source, -1, 0, 10));
    REQUIRE_THROWS(f.p.add_clip(f.first, f.source, 0, -1, 10));
    REQUIRE_THROWS(f.p.add_clip(f.first, f.source, 0, 10, 10));
    REQUIRE_THROWS(f.p.add_clip(f.first, f.source, 0, 20, 10));
    REQUIRE_THROWS(f.p.add_clip(f.first, f.source, 0, 0, 1001));
    REQUIRE_THROWS(f.p.add_clip(f.first, f.source, max, 0, 10));
    REQUIRE_THROWS(f.p.add_clip(f.first, "missing", 0, 0, 10));
    REQUIRE_THROWS(f.p.add_clip("missing", f.source, 0, 0, 10));
    REQUIRE_THROWS(f.p.move_clip(f.clip_id, f.second, -1));
    REQUIRE_THROWS(f.p.move_clip(f.clip_id, f.second, max));
    REQUIRE_THROWS(f.p.move_clip(f.clip_id, "missing", 0));
    REQUIRE_THROWS(f.p.remove_clip("missing"));
    REQUIRE_THROWS(f.p.remove_track("missing"));
    REQUIRE_THROWS(f.p.set_track_mute("missing", true));
    REQUIRE_THROWS(f.p.split_clip(f.clip_id, 0));
    REQUIRE_THROWS(f.p.split_clip(f.clip_id, 1000));
    REQUIRE(f.p == before);
}

TEST_CASE("Mover dentro y entre pistas conserva identidad y actualiza duración", "[model]")
{
    fixture f;
    f.p.move_clip(f.clip_id, f.first, 500);
    REQUIRE(f.p.length() == 1500);
    f.p.move_clip(f.clip_id, f.second, 2000);
    REQUIRE(f.p.tracks()[0].clips.empty());
    REQUIRE(f.p.tracks()[1].clips[0].id == f.clip_id);
    REQUIRE(f.p.length() == 3000);
    f.p.remove_track(f.second);
    REQUIRE(f.p.length() == 0);
    REQUIRE(f.p.sources().size() == 1);
}

TEST_CASE("Los historiales son independientes y detectan mutaciones externas", "[commands]")
{
    fixture a, b;
    command_history ha, hb;
    ha.execute(a.p, set_track_mute{a.first, true});
    REQUIRE_FALSE(hb.can_undo());
    REQUIRE_FALSE(b.p.tracks()[0].muted);
    a.p.add_track("Externa");
    const auto before = a.p;
    REQUIRE_THROWS(ha.undo(a.p));
    REQUIRE(a.p == before);
    REQUIRE(ha.can_undo());
}


TEST_CASE("Volumen y fades se deshacen y rechazan valores inválidos", "[commands][tools]")
{
    fixture f;
    command_history h;
    const auto original = f.p;
    h.execute(f.p, set_clip_gain{f.clip_id, 6});
    h.execute(f.p, set_clip_fades{f.clip_id, 300, 400, true});
    const auto changed = f.p;
    REQUIRE(changed.tracks()[0].clips[0].gain_db == 6);
    REQUIRE(changed.tracks()[0].clips[0].fade_out == 400);
    REQUIRE_THROWS(h.execute(f.p, set_clip_gain{f.clip_id, std::numeric_limits<double>::infinity()}));
    REQUIRE_THROWS(h.execute(f.p, set_clip_fades{f.clip_id, 1001, 0, false}));
    REQUIRE(f.p == changed);
    h.undo(f.p); h.undo(f.p);
    REQUIRE(f.p == original);
    h.redo(f.p); h.redo(f.p);
    REQUIRE(f.p == changed);
}
