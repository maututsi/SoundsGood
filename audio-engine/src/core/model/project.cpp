#include "project.h"

#include <algorithm>
#include <stdexcept>

namespace soundsgood::core
{
    project::project(std::string id) : id_(std::move(id)) {}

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
        return std::string(prefix) + "-" + std::to_string(++id_counter_);
    }
}
