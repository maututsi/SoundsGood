#pragma once

#include <atomic>
#include <cstdint>
#include <memory>

#include <juce_audio_basics/juce_audio_basics.h>

#include "graph_exchange.h"
#include "transport.h"

namespace soundsgood::audio
{
    struct preview_snapshot
    {
        bool playing = false;
        std::int64_t position = 0;
        std::int64_t length = 0;
    };

    /**
     * Reproduce un audio suelto (una toma o un sonido de "Elegir sonidos"),
     * independiente del transporte del proyecto. El buffer ya viene a la
     * frecuencia de salida; si es mono suena en los dos canales.
     *
     * Igual que el transporte: los métodos públicos se llaman desde el hilo
     * principal y solo escriben atómicos; render_add() corre en el hilo de audio.
     */
    class preview_player
    {
    public:
        preview_player() = default;

        /** Cambia el audio (null = ninguno). Se detiene y vuelve al inicio. */
        void set_source(std::shared_ptr<const juce::AudioBuffer<float>> buffer);

        void play();
        void pause();
        /** Se limita a [0, duración]. */
        void seek(std::int64_t position);

        preview_snapshot snapshot() const noexcept;

        /** Hilo de audio: suma la vista previa a `out` (no la reemplaza). */
        void render_add(juce::AudioBuffer<float>& out, int start, int count) noexcept;
        /** Hilo de audio: deja de usar el buffer (al detener el dispositivo). */
        void release() noexcept { buffers_.release(); }

    private:
        graph_exchange<juce::AudioBuffer<float>> buffers_;
        std::atomic<bool> playing_{false};
        std::atomic<std::int64_t> position_{0};
        std::atomic<std::int64_t> length_{0};
        std::atomic<std::int64_t> pending_seek_{-1};
    };

    /**
     * Lo que va a la salida de audio: el transporte del proyecto más la vista
     * previa. Sin locks (a diferencia de juce::MixerAudioSource).
     */
    class output_mixer : public juce::AudioSource
    {
    public:
        output_mixer(transport& project, preview_player& preview) : project_(project), preview_(preview) {}

        void prepareToPlay(int samples_per_block, double sample_rate) override;
        void releaseResources() override;
        void getNextAudioBlock(const juce::AudioSourceChannelInfo& info) override;

    private:
        transport& project_;
        preview_player& preview_;
    };
}
