#include "timeline_renderer.h"

#include <algorithm>

namespace soundsgood::audio
{
    void render_block(const playback_graph& graph,
                      std::int64_t position,
                      juce::AudioBuffer<float>& output,
                      int start_sample,
                      int num_samples) noexcept
    {
        const int out_channels = output.getNumChannels();
        for (int ch = 0; ch < out_channels; ++ch)
            output.clear(ch, start_sample, num_samples);

        const std::int64_t block_end = position + num_samples;

        for (const auto& clip : graph.clips)
        {
            const std::int64_t clip_end = clip.timeline_start + clip.length;
            const std::int64_t from = std::max(position, clip.timeline_start);
            const std::int64_t to = std::min(block_end, clip_end);
            if (from >= to)
                continue;

            const int count = static_cast<int>(to - from);
            const int out_offset = start_sample + static_cast<int>(from - position);
            const int in_offset = static_cast<int>(clip.source_start + (from - clip.timeline_start));
            const int in_channels = clip.buffer->getNumChannels();

            for (int ch = 0; ch < out_channels; ++ch)
            {
                // Una fuente mono suena igual en los dos canales.
                const int source_ch = std::min(ch, in_channels - 1);
                if (clip.processing.fade_in == 0 && clip.processing.fade_out == 0)
                    output.addFrom(ch, out_offset, *clip.buffer, source_ch, in_offset, count, clip.processing.gain);
                else
                    for (int i = 0; i < count; ++i)
                        output.addSample(ch, out_offset + i, clip.buffer->getSample(source_ch, in_offset + i)
                            * clip_envelope(clip.processing, clip.envelope_offset + from - clip.timeline_start + i,
                                            clip.envelope_length));
            }
        }
    }
}
