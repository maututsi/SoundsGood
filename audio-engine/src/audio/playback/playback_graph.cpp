#include "playback_graph.h"

namespace soundsgood::audio
{
    std::shared_ptr<const playback_graph> compile_graph(const core::project& project, const buffer_lookup& lookup)
    {
        auto graph = std::make_shared<playback_graph>();
        graph->length = project.length();

        for (const auto& track : project.tracks())
        {
            if (track.muted)
                continue;

            for (const auto& clip : track.clips)
            {
                auto buffer = lookup(clip.source_id);
                if (buffer == nullptr || clip.length() <= 0)
                    continue;
                graph->clips.push_back({std::move(buffer), clip.timeline_start, clip.source_start, clip.length()});
            }
        }
        return graph;
    }
}
