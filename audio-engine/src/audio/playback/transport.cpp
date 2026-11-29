#include "transport.h"

#include <algorithm>

#include "timeline_renderer.h"

namespace soundsgood::audio
{
    void transport::set_graph(std::shared_ptr<const playback_graph> graph)
    {
        const std::int64_t length = graph ? graph->length : 0;
        graphs_.publish(std::move(graph));
        length_.store(length);
        if (position_.load() > length)
            seek(length);
    }

    void transport::play()
    {
        const std::int64_t length = length_.load();
        if (length <= 0)
            return;
        // Si el cursor quedó al final, empieza de nuevo.
        if (position_.load() >= length)
            seek(0);
        playing_.store(true);
    }

    void transport::pause()
    {
        playing_.store(false);
    }

    void transport::seek(std::int64_t position)
    {
        const std::int64_t clamped = std::clamp<std::int64_t>(position, 0, length_.load());
        pending_seek_.store(clamped);
        position_.store(clamped); // para que la interfaz lo vea de inmediato
    }

    transport_snapshot transport::snapshot() const noexcept
    {
        return {playing_.load(), position_.load(), length_.load()};
    }

    void transport::prepareToPlay(int, double) {}

    void transport::releaseResources()
    {
        graphs_.release();
    }

    void transport::getNextAudioBlock(const juce::AudioSourceChannelInfo& info)
    {
        const playback_graph* graph = graphs_.acquire();

        std::int64_t position = position_.load();
        const std::int64_t seek_to = pending_seek_.exchange(-1);
        if (seek_to >= 0)
            position = seek_to;

        if (graph == nullptr || !playing_.load())
        {
            info.clearActiveBufferRegion();
            position_.store(position);
            return;
        }

        render_block(*graph, position, *info.buffer, info.startSample, info.numSamples);

        position += info.numSamples;
        if (position >= graph->length)
        {
            position = graph->length;
            playing_.store(false);
        }

        // Si llegó un seek mientras se renderizaba, gana el seek.
        if (pending_seek_.load() < 0)
            position_.store(position);
    }
}
