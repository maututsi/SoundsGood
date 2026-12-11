#pragma once

#include "core/model/project.h"
#include <optional>
#include <variant>

namespace soundsgood::core
{
    struct add_track { std::string name; };
    struct remove_track { std::string track_id; };
    struct set_track_mute { std::string track_id; bool muted; };
    struct add_clip
    {
        std::string track_id, source_id;
        std::int64_t timeline_start, source_start, source_end;
    };
    struct remove_clip { std::string clip_id; };
    struct move_clip { std::string clip_id, track_id; std::int64_t timeline_start; };
    struct split_clip { std::string clip_id; std::int64_t at; };
    struct set_clip_speed { std::string clip_id; double speed; };
    struct set_clip_effects { std::string clip_id; double echo, reverb; };
    struct set_clip_gain { std::string clip_id; double db; };
    struct set_clip_fades { std::string clip_id; std::int64_t fade_in, fade_out; bool smooth; };
    /**
     * Pega un clip copiado. Sin `track_id` lo pone en una pista nueva llamada
     * `track_name`. Con `source`, registra antes esa fuente (audio copiado de otro
     * proyecto); deshacer quita el clip, la pista nueva y la fuente.
     */
    struct paste_clip
    {
        std::string track_id, track_name;
        std::int64_t timeline_start;
        clip value;
        std::optional<source_info> source;
    };
    using edit = std::variant<add_track, remove_track, set_track_mute, add_clip,
                              remove_clip, move_clip, split_clip, set_clip_gain, set_clip_fades, set_clip_effects, set_clip_speed,
                              paste_clip>;

    /** Guarda solo metadatos, nunca muestras de audio. Un fallo no modifica el proyecto. */
    class command
    {
    public:
        explicit command(edit operation) : operation_(std::move(operation)) {}
        void apply(project& value);
        void revert(project& value) const;
    private:
        edit operation_;
        std::optional<project> before_, after_;
    };

    /** Una instancia por proyecto. Las mutaciones externas requieren clear(). */
    class command_history
    {
    public:
        void execute(project& value, edit operation);
        void undo(project& value);
        void redo(project& value);
        bool can_undo() const { return cursor_ > 0; }
        bool can_redo() const { return cursor_ < commands_.size(); }
        void clear() { commands_.clear(); cursor_ = 0; }
    private:
        std::vector<command> commands_;
        std::size_t cursor_ = 0;
    };
}
