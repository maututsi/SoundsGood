#pragma once

#include <atomic>
#include <cstdint>
#include <memory>

#include <juce_audio_basics/juce_audio_basics.h>

#include "graph_exchange.h"
#include "playback_graph.h"

namespace soundsgood::audio
{
    struct transport_snapshot
    {
        bool playing = false;
        std::int64_t position = 0;
        std::int64_t length = 0;
    };

    /**
     * Reproduce un playback_graph. Es un juce::AudioSource: el dispositivo de
     * audio (real o virtual) llama a getNextAudioBlock desde su propio hilo.
     *
     * Los métodos públicos (salvo getNextAudioBlock) se llaman desde el hilo
     * principal y solo escriben atómicos; snapshot() se puede leer desde cualquier hilo.
     */
    class transport : public juce::AudioSource
    {
    public:
        transport() = default;
        ~transport() override = default;

        /** Hilo principal: cambia lo que suena (al editar o al cambiar de proyecto). */
        void set_graph(std::shared_ptr<const playback_graph> graph);

        void play();
        void pause();
        /** Mueve el cursor; se limita a [0, duración]. */
        void seek(std::int64_t position);

        transport_snapshot snapshot() const noexcept;

        // juce::AudioSource (hilo de audio)
        void prepareToPlay(int samples_per_block, double sample_rate) override;
        void releaseResources() override;
        void getNextAudioBlock(const juce::AudioSourceChannelInfo& info) override;

    private:
        graph_exchange<playback_graph> graphs_;

        std::atomic<bool> playing_{false};
        std::atomic<std::int64_t> position_{0};
        std::atomic<std::int64_t> length_{0};
        /** Seek pendiente que el hilo de audio aplica al empezar el siguiente bloque (-1 = ninguno). */
        std::atomic<std::int64_t> pending_seek_{-1};
    };
}
