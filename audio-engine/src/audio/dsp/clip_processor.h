#pragma once

#include <cstdint>
#include <juce_audio_basics/juce_audio_basics.h>

namespace soundsgood::audio
{
    enum class fade_curve { linear, smooth };

    /** Parámetros compilados fuera del callback de audio. Duraciones en samples. */
    struct clip_processing
    {
        float gain = 1.0f;
        std::int64_t fade_in = 0;
        std::int64_t fade_out = 0;
        fade_curve curve = fade_curve::linear;
    };

    /** Valida los parámetros y convierte dB a amplitud. No se llama en el callback. */
    clip_processing prepare_clip_processing(double gain_db, std::int64_t fade_in,
                                             std::int64_t fade_out, std::int64_t clip_length,
                                             fade_curve curve);

    /** Envolvente en una posición relativa al clip; los fades solapados se multiplican. */
    float clip_envelope(const clip_processing&, std::int64_t position,
                        std::int64_t clip_length) noexcept;

    /** Procesa un bloque en sitio sin reservar memoria ni bloquear. */
    void process_clip_block(juce::AudioBuffer<float>& buffer, int start, int count,
                            std::int64_t clip_position, std::int64_t clip_length,
                            const clip_processing&) noexcept;
}
