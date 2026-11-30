#include "project.h"

#include <algorithm>
#include <charconv>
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
        if (!source || c.source_start < 0 || c.source_end <= c.source_start
            || c.source_end > source->length || c.timeline_start < 0)
            throw std::invalid_argument("Rango de clip inválido");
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

    const clip& project::add_clip(const std::string& track_id, const std::string& source_id,
                                 std::int64_t start, std::int64_t from, std::int64_t end)
    {
        auto& t = require_track(track_id);
        clip c{"", source_id, start, from, end};
        validate_clip(c);
        c.id = next_id("clp");
        t.clips.push_back(std::move(c));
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
        if (&from == &to) *it = std::move(moved);
        else
        {
            to.clips.push_back(std::move(moved));
            from.clips.erase(it);
        }
    }

    void project::split_clip(const std::string& id, std::int64_t at)
    {
        auto& t = clip_track(id);
        auto it = std::find_if(t.clips.begin(), t.clips.end(),
                               [&](const clip& c) { return c.id == id; });
        if (at <= it->timeline_start || at >= it->timeline_end())
            throw std::invalid_argument("El corte debe estar dentro del clip");
        auto left = *it;
        auto right = left;
        right.id = next_id("clp");
        right.source_start += at - left.timeline_start;
        right.timeline_start = at;
        left.source_end = right.source_start;
        const auto index = static_cast<std::size_t>(it - t.clips.begin());
        t.clips.insert(it + 1, std::move(right));
        t.clips[index] = std::move(left);
    }
}
