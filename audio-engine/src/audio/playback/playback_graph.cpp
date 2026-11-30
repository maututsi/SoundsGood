#include "playback_graph.h"
#include "audio/dsp/clip_effects.h"
#include "audio/dsp/time_stretch.h"
#include <limits>
#include <stdexcept>

namespace soundsgood::audio
{
    std::shared_ptr<const playback_graph> compile_graph(const core::project& project, const buffer_lookup& lookup, const playback_graph* previous)
    {
        auto graph = std::make_shared<playback_graph>();
        graph->length = project.length();
        auto cached = [&](const auto& source, double speed, double echo, double reverb,
                          std::int64_t start, std::int64_t length, auto&& compute) {
            auto matches = [&](const processed_audio& item) {
                return item.source == source && item.speed == speed && item.echo == echo
                    && item.reverb == reverb && item.start == start && item.length == length;
            };
            for (const auto& item : graph->processed) if (matches(item)) return item.result;
            if (previous)
                for (const auto& item : previous->processed)
                    if (matches(item)) { graph->processed.push_back(item); return item.result; }
            std::shared_ptr<const juce::AudioBuffer<float>> result = compute();
            graph->processed.push_back({source, result, speed, echo, reverb, start, length});
            return result;
        };

        for (const auto& track : project.tracks())
        {
            if (track.muted)
                continue;

            for (const auto& clip : track.clips)
            {
                auto buffer = lookup(clip.source_id);
                if (buffer == nullptr || clip.length() <= 0)
                    continue;
                if (clip.speed != 1)
                    buffer = cached(buffer, clip.speed, 0, 0, 0, buffer->getNumSamples(), [&] {
                        return std::make_shared<juce::AudioBuffer<float>>(stretch_audio(*buffer, core::project_sample_rate, clip.speed));
                    });
                auto source_start = clip.source_start;
                if (clip.echo > 0 || clip.reverb > 0)
                {
                    const auto count = clip.effect_length == 0 ? clip.length() : clip.effect_length;
                    const auto start = clip.source_start - clip.effect_offset;
                    if (count > std::numeric_limits<int>::max() || start > buffer->getNumSamples()
                        || count > buffer->getNumSamples() - start)
                        throw std::invalid_argument("Audio insuficiente para procesar el clip");
                    buffer = cached(buffer, 1, clip.echo, clip.reverb, start, count, [&] {
                        auto processed = std::make_shared<juce::AudioBuffer<float>>(buffer->getNumChannels(), static_cast<int>(count));
                        for (int ch = 0; ch < buffer->getNumChannels(); ++ch)
                            processed->copyFrom(ch, 0, *buffer, ch, static_cast<int>(start), static_cast<int>(count));
                        apply_clip_effects(*processed, core::project_sample_rate, clip.echo, clip.reverb);
                        return processed;
                    });
                    source_start = clip.effect_offset;
                }
                const auto length = clip.envelope_length == 0 ? clip.length() : clip.envelope_length;
                const auto processing = prepare_clip_processing(clip.gain_db, clip.fade_in, clip.fade_out, length,
                    clip.smooth_fades ? fade_curve::smooth : fade_curve::linear);
                graph->clips.push_back({std::move(buffer), clip.timeline_start, source_start, clip.length(),
                    processing, clip.envelope_offset, length});
            }
        }
        return graph;
    }
}
