#include "project.h"

#include <algorithm>
#include <cmath>
#include <charconv>
#include <cstdlib>
#include <limits>
#include <set>
#include <stdexcept>

namespace soundsgood::core
{
    project::project(std::string id) : id_(std::move(id)) {}

    namespace
    {
        /** "clp-12" → 12; 0 si el id no tiene ese formato. */
        std::uint64_t id_number(const std::string& id)
        {
            const auto dash = id.rfind('-');
            if (dash == std::string::npos)
                return 0;
            std::uint64_t value = 0;
            const char* first = id.data() + dash + 1;
            const char* last = id.data() + id.size();
            const auto [end, error] = std::from_chars(first, last, value);
            return error == std::errc{} && end == last ? value : 0;
        }
    }

    project project::restore(std::string id, std::vector<source_info> sources, std::vector<track> tracks,
                             std::uint64_t next_id)
    {
        project result(std::move(id));
        std::set<std::string> ids;
        std::uint64_t highest = 0;
        auto claim = [&](const std::string& value, const char* what) {
            if (value.empty())
                throw std::invalid_argument(std::string("Hay ") + what + " sin id");
            if (!ids.insert(value).second)
                throw std::invalid_argument("El id " + value + " está repetido");
            highest = std::max(highest, id_number(value));
        };

        for (auto& source : sources)
        {
            claim(source.id, "una fuente");
            if (source.length <= 0)
                throw std::invalid_argument("La fuente " + source.id + " no tiene duración");
            if (source.channels < 1 || source.channels > 2)
                throw std::invalid_argument("La fuente " + source.id + " debe tener 1 o 2 canales");
            if (source.file_name.empty())
                throw std::invalid_argument("La fuente " + source.id + " no tiene archivo");
        }
        result.sources_ = std::move(sources);

        for (const auto& t : tracks)
        {
            claim(t.id, "una pista");
            for (const auto& c : t.clips)
            {
                claim(c.id, "un clip");
                result.validate_clip(c);
            }
        }
        result.tracks_ = std::move(tracks);
        result.id_counter_ = std::max(next_id, highest);
        return result;
    }

    std::int64_t project::length() const
    {
        std::int64_t end = 0;
        for (const auto& t : tracks_)
            for (const auto& c : t.clips)
                end = std::max(end, c.timeline_end());
        return end;
    }

    const source_info* project::find_source(const std::string& source_id) const
    {
        auto it = std::find_if(sources_.begin(), sources_.end(),
                               [&](const source_info& s) { return s.id == source_id; });
        return it == sources_.end() ? nullptr : &*it;
    }

    const source_info& project::add_source(std::string file_name, std::int64_t length, int channels)
    {
        if (length <= 0)
            throw std::invalid_argument("La fuente debe durar más de 0 samples");
        if (channels < 1 || channels > 2)
            throw std::invalid_argument("La fuente debe tener 1 o 2 canales");

        sources_.push_back({next_id("src"), std::move(file_name), length, channels});
        return sources_.back();
    }

    const track& project::add_track_with_source(const std::string& source_id, std::string track_name)
    {
        const source_info* source = find_source(source_id);
        if (source == nullptr)
            throw std::invalid_argument("No existe la fuente " + source_id);

        track t;
        t.id = next_id("trk");
        t.name = std::move(track_name);
        t.clips.push_back({next_id("clp"), source->id, 0, 0, source->length});
        tracks_.push_back(std::move(t));
        return tracks_.back();
    }

    std::string project::next_id(const char* prefix)
    {
        if (id_counter_ == std::numeric_limits<std::uint64_t>::max())
            throw std::overflow_error("Se agotaron los ids del proyecto");
        return std::string(prefix) + "-" + std::to_string(++id_counter_);
    }

    track& project::require_track(const std::string& id)
    {
        for (auto& t : tracks_)
            if (t.id == id) return t;
        throw std::invalid_argument("No existe la pista " + id);
    }

    track& project::clip_track(const std::string& id)
    {
        for (auto& t : tracks_)
            for (const auto& c : t.clips)
                if (c.id == id) return t;
        throw std::invalid_argument("No existe el clip " + id);
    }

    void project::validate_clip(const clip& c) const
    {
        const auto* source = find_source(c.source_id);
        if (!source) throw std::invalid_argument("Rango de clip inválido");
        if (!std::isfinite(c.speed) || c.speed < 0.5 || c.speed > 2)
            throw std::invalid_argument("Velocidad inválida");
        const double processed_length = std::round(static_cast<double>(source->length) / c.speed);
        if (processed_length > std::numeric_limits<int>::max())
            throw std::invalid_argument("Audio demasiado largo para procesar");
        const auto available = static_cast<std::int64_t>(processed_length);
        if (c.speed_start != -1 || c.speed_end != -1)
        {
            if (!std::isfinite(c.speed_start) || !std::isfinite(c.speed_end)
                || c.speed_start < 0 || c.speed_end <= c.speed_start || c.speed_end > static_cast<double>(source->length)
                || std::llround(c.speed_start / c.speed) != c.source_start
                || std::llround(c.speed_end / c.speed) != c.source_end)
                throw std::invalid_argument("Límites originales inválidos");
        }
        if (c.source_start < 0 || c.source_end <= c.source_start
            || c.source_end > available || c.timeline_start < 0)
            throw std::invalid_argument("Rango de clip inválido");
        const auto effect_length = c.effect_length == 0 ? c.length() : c.effect_length;
        if (!std::isfinite(c.echo) || c.echo < 0 || c.echo > 1
            || !std::isfinite(c.reverb) || c.reverb < 0 || c.reverb > 1
            || c.effect_offset < 0 || c.effect_offset > c.source_start
            || effect_length < c.length() || c.effect_offset > effect_length - c.length()
            || effect_length > available - (c.source_start - c.effect_offset))
            throw std::invalid_argument("Parámetros de efectos inválidos");
        const auto envelope_length = c.envelope_length == 0 ? c.length() : c.envelope_length;
        if (!std::isfinite(c.gain_db) || c.gain_db < -60 || c.gain_db > 24
            || c.fade_in < 0 || c.fade_out < 0 || c.fade_in > envelope_length || c.fade_out > envelope_length
            || c.envelope_offset < 0 || envelope_length < c.length()
            || c.envelope_offset > envelope_length - c.length())
            throw std::invalid_argument("Parámetros de clip inválidos");
        if (c.timeline_start > std::numeric_limits<std::int64_t>::max() - c.length())
            throw std::invalid_argument("El clip excede la línea de tiempo");
    }

    const track& project::add_track(std::string name)
    {
        tracks_.push_back({next_id("trk"), std::move(name), false, {}});
        return tracks_.back();
    }

    void project::remove_track(const std::string& id)
    {
        require_track(id);
        const auto removed_id = id;
        std::erase_if(tracks_, [&](const track& t) { return t.id == removed_id; });
    }

    void project::set_track_mute(const std::string& id, bool muted)
    {
        require_track(id).muted = muted;
    }

    std::int64_t project::free_start(const std::string& track_id, std::int64_t desired,
                                     std::int64_t length, const std::string& ignore_clip_id) const
    {
        const auto found = std::find_if(tracks_.begin(), tracks_.end(),
                                        [&](const track& t) { return t.id == track_id; });
        if (found == tracks_.end())
            throw std::invalid_argument("No existe la pista " + track_id);
        desired = std::max<std::int64_t>(0, desired);

        std::vector<std::pair<std::int64_t, std::int64_t>> taken;
        for (const auto& c : found->clips)
            if (c.id != ignore_clip_id) taken.emplace_back(c.timeline_start, c.timeline_end());
        std::sort(taken.begin(), taken.end());

        // Recorre los huecos entre clips (y el que sigue al último, sin fin) y
        // se queda con la posición que cabe más cerca de la pedida.
        std::int64_t best = -1;
        std::int64_t gap_start = 0;
        auto consider = [&](std::int64_t from, std::int64_t to) {
            if (to - from < length) return;
            const auto candidate = std::clamp(desired, from, to - length);
            if (best < 0 || std::llabs(candidate - desired) < std::llabs(best - desired))
                best = candidate;
        };
        for (const auto& [start, end] : taken)
        {
            if (start > gap_start) consider(gap_start, start);
            gap_start = std::max(gap_start, end);
        }
        consider(gap_start, std::max(gap_start, desired) + length);
        return best;
    }

    void project::require_no_overlap(const track& t, const clip& value) const
    {
        for (const auto& c : t.clips)
            if (c.id != value.id && c.timeline_start < value.timeline_end()
                && value.timeline_start < c.timeline_end())
                throw std::invalid_argument("Los clips no se pueden encimar en una misma pista");
    }

    const clip& project::add_clip(const std::string& track_id, const std::string& source_id,
                                 std::int64_t start, std::int64_t from, std::int64_t end)
    {
        auto& t = require_track(track_id);
        clip c{"", source_id, start, from, end};
        validate_clip(c);
        c.timeline_start = free_start(track_id, start, c.length());
        c.id = next_id("clp");
        t.clips.push_back(std::move(c));
        return t.clips.back();
    }

    const clip& project::paste_clip(const std::string& track_id, std::int64_t start, clip value,
                                   const source_info* source)
    {
        auto& t = require_track(track_id);
        if (source != nullptr)
            value.source_id = add_source(source->file_name, source->length, source->channels).id;
        value.timeline_start = start;
        validate_clip(value);
        value.timeline_start = free_start(track_id, start, value.length());
        value.id = next_id("clp");
        t.clips.push_back(std::move(value));
        return t.clips.back();
    }

    void project::remove_clip(const std::string& id)
    {
        auto& t = clip_track(id);
        const auto removed_id = id;
        std::erase_if(t.clips, [&](const clip& c) { return c.id == removed_id; });
    }

    void project::move_clip(const std::string& id, const std::string& track_id, std::int64_t start)
    {
        auto& from = clip_track(id);
        auto& to = require_track(track_id);
        auto it = std::find_if(from.clips.begin(), from.clips.end(),
                               [&](const clip& c) { return c.id == id; });
        auto moved = *it;
        moved.timeline_start = start;
        validate_clip(moved);
        // Si cae encima de otro clip, se acomoda en el hueco libre más cercano.
        moved.timeline_start = free_start(track_id, start, moved.length(), id);
        if (&from == &to) *it = std::move(moved);
        else
        {
            to.clips.push_back(std::move(moved));
            from.clips.erase(it);
        }
    }

    void project::set_clip_speed(const std::string& id, double speed)
    {
        if (!std::isfinite(speed) || speed < 0.5 || speed > 2)
            throw std::invalid_argument("La velocidad debe estar entre 0.5 y 2");
        auto& t = clip_track(id);
        auto& c = *std::find_if(t.clips.begin(), t.clips.end(), [&](const clip& v) { return v.id == id; });
        if (c.speed == speed) return;
        auto next = c;
        if (next.speed_start < 0)
        {
            next.speed_start = static_cast<double>(c.source_start) * c.speed;
            next.speed_end = std::min(static_cast<double>(find_source(c.source_id)->length), static_cast<double>(c.source_end) * c.speed);
        }
        next.speed = speed;
        next.source_start = std::llround(next.speed_start / speed);
        next.source_end = std::llround(next.speed_end / speed);
        next.fade_in = static_cast<std::int64_t>(std::llround(std::min(static_cast<double>(next.length()), c.fade_in * c.speed / speed)));
        next.fade_out = static_cast<std::int64_t>(std::llround(std::min(static_cast<double>(next.length()), c.fade_out * c.speed / speed)));
        next.envelope_offset = 0; next.envelope_length = 0;
        next.effect_offset = 0; next.effect_length = 0;
        validate_clip(next);
        // Más lento es más largo: no puede crecer encima del clip que sigue.
        require_no_overlap(t, next);
        c = std::move(next);
    }

    void project::set_clip_effects(const std::string& id, double echo, double reverb)
    {
        auto& t = clip_track(id);
        auto& c = *std::find_if(t.clips.begin(), t.clips.end(), [&](const clip& v) { return v.id == id; });
        auto next = c;
        next.echo = echo; next.reverb = reverb;
        next.effect_offset = 0; next.effect_length = 0;
        validate_clip(next); c = std::move(next);
    }

    void project::set_clip_gain(const std::string& id, double db)
    {
        auto& t = clip_track(id);
        auto& c = *std::find_if(t.clips.begin(), t.clips.end(), [&](const clip& v) { return v.id == id; });
        auto next = c; next.gain_db = db;
        validate_clip(next); c = std::move(next);
    }

    void project::set_clip_fades(const std::string& id, std::int64_t in, std::int64_t out, bool smooth)
    {
        auto& t = clip_track(id);
        auto& c = *std::find_if(t.clips.begin(), t.clips.end(), [&](const clip& v) { return v.id == id; });
        auto next = c;
        next.fade_in = in; next.fade_out = out; next.smooth_fades = smooth;
        next.envelope_offset = 0; next.envelope_length = 0;
        validate_clip(next); c = std::move(next);
    }

    void project::split_clip(const std::string& id, std::int64_t at)
    {
        auto& t = clip_track(id);
        auto it = std::find_if(t.clips.begin(), t.clips.end(),
                               [&](const clip& c) { return c.id == id; });
        if (at <= it->timeline_start || at >= it->timeline_end())
            throw std::invalid_argument("El corte debe estar dentro del clip");
        auto left = *it;
        if (left.envelope_length == 0) left.envelope_length = left.length();
        if (left.effect_length == 0) left.effect_length = left.length();
        auto right = left;
        right.effect_offset += at - left.timeline_start;
        right.envelope_offset += at - left.timeline_start;
        right.id = next_id("clp");
        right.source_start += at - left.timeline_start;
        right.timeline_start = at;
        left.source_end = right.source_start;
        if (left.speed_start >= 0)
        {
            left.speed_end = static_cast<double>(left.source_end) * left.speed;
            right.speed_start = left.speed_end;
        }
        const auto index = static_cast<std::size_t>(it - t.clips.begin());
        t.clips.insert(it + 1, std::move(right));
        t.clips[index] = std::move(left);
    }
}
