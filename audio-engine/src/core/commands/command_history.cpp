#include "command_history.h"
#include <stdexcept>
#include <type_traits>

namespace soundsgood::core
{
    void command::apply(project& value)
    {
        if (after_)
        {
            if (value != *before_) throw std::logic_error("El proyecto cambió fuera del historial");
            value = *after_;
            return;
        }
        auto candidate = value;
        std::visit([&](const auto& op)
        {
            using T = std::decay_t<decltype(op)>;
            if constexpr (std::is_same_v<T, set_clip_speed>) candidate.set_clip_speed(op.clip_id, op.speed);
            else if constexpr (std::is_same_v<T, set_clip_effects>) candidate.set_clip_effects(op.clip_id, op.echo, op.reverb);
            else if constexpr (std::is_same_v<T, set_clip_gain>) candidate.set_clip_gain(op.clip_id, op.db);
            else if constexpr (std::is_same_v<T, set_clip_fades>) candidate.set_clip_fades(op.clip_id, op.fade_in, op.fade_out, op.smooth);
            else if constexpr (std::is_same_v<T, add_track>) candidate.add_track(op.name);
            else if constexpr (std::is_same_v<T, remove_track>) candidate.remove_track(op.track_id);
            else if constexpr (std::is_same_v<T, set_track_mute>) candidate.set_track_mute(op.track_id, op.muted);
            else if constexpr (std::is_same_v<T, add_clip>)
                candidate.add_clip(op.track_id, op.source_id, op.timeline_start, op.source_start, op.source_end);
            else if constexpr (std::is_same_v<T, remove_clip>) candidate.remove_clip(op.clip_id);
            else if constexpr (std::is_same_v<T, move_clip>)
                candidate.move_clip(op.clip_id, op.track_id, op.timeline_start);
            else if constexpr (std::is_same_v<T, split_clip>) candidate.split_clip(op.clip_id, op.at);
            else if constexpr (std::is_same_v<T, paste_clip>)
            {
                const auto track_id = op.track_id.empty() ? candidate.add_track(op.track_name).id : op.track_id;
                candidate.paste_clip(track_id, op.timeline_start, op.value, op.source ? &*op.source : nullptr);
            }
        }, operation_);
        before_ = value;
        after_ = candidate;
        value = std::move(candidate);
    }

    void command::revert(project& value) const
    {
        if (!before_ || value != *after_)
            throw std::logic_error("El comando no está aplicado a este proyecto");
        value = *before_;
    }

    void command_history::execute(project& value, edit operation)
    {
        command next(std::move(operation));
        auto candidate = value;
        next.apply(candidate);
        // Reservar antes de descartar redo: incluso un fallo de memoria conserva el historial.
        commands_.reserve(cursor_ + 1);
        commands_.erase(commands_.begin() + cursor_, commands_.end());
        commands_.push_back(std::move(next));
        ++cursor_;
        value = std::move(candidate);
    }

    void command_history::undo(project& value)
    {
        if (!can_undo()) return;
        commands_[cursor_ - 1].revert(value);
        --cursor_;
    }

    void command_history::redo(project& value)
    {
        if (!can_redo()) return;
        commands_[cursor_].apply(value);
        ++cursor_;
    }
}
