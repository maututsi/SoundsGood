#include "preview_player.h"

#include <algorithm>

namespace soundsgood::audio
{
    void preview_player::set_source(std::shared_ptr<const juce::AudioBuffer<float>> buffer)
    {
        playing_.store(false);
        const std::int64_t length = buffer ? buffer->getNumSamples() : 0;
        buffers_.publish(std::move(buffer));
        length_.store(length);
        seek(0);
    }

    void preview_player::play()
    {
        const std::int64_t length = length_.load();
        if (length <= 0)
            return;
        if (position_.load() >= length)
            seek(0);
        playing_.store(true);
    }

    void preview_player::pause()
    {
        playing_.store(false);
    }

    void preview_player::seek(std::int64_t position)
    {
        const std::int64_t clamped = std::clamp<std::int64_t>(position, 0, length_.load());
        pending_seek_.store(clamped);
        position_.store(clamped);
    }

    preview_snapshot preview_player::snapshot() const noexcept
    {
        return {playing_.load(), position_.load(), length_.load()};
    }

    void preview_player::render_add(juce::AudioBuffer<float>& out, int start, int count) noexcept
    {
        const juce::AudioBuffer<float>* source = buffers_.acquire();

        std::int64_t position = position_.load();
        const std::int64_t seek_to = pending_seek_.exchange(-1);
        if (seek_to >= 0)
            position = seek_to;

        if (source == nullptr || !playing_.load() || count <= 0)
        {
            position_.store(position);
            return;
        }

        const std::int64_t length = source->getNumSamples();
        const int available = static_cast<int>(std::clamp<std::int64_t>(length - position, 0, count));
        if (available > 0)
        {
            const int source_channels = source->getNumChannels();
            for (int c = 0; c < out.getNumChannels(); ++c)
            {
                const int from = std::min(c, source_channels - 1);
                out.addFrom(c, start, *source, from, static_cast<int>(position), available);
            }
        }

        position += available;
        if (position >= length)
        {
            position = length;
            playing_.store(false);
        }
        if (pending_seek_.load() < 0)
            position_.store(position);
    }

    void output_mixer::prepareToPlay(int samples_per_block, double sample_rate)
    {
        project_.prepareToPlay(samples_per_block, sample_rate);
    }

    void output_mixer::releaseResources()
    {
        project_.releaseResources();
        preview_.release();
    }

    void output_mixer::getNextAudioBlock(const juce::AudioSourceChannelInfo& info)
    {
        project_.getNextAudioBlock(info);
        preview_.render_add(*info.buffer, info.startSample, info.numSamples);
    }
}
