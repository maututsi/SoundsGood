#pragma once

#include <cstdint>

#include <juce_audio_basics/juce_audio_basics.h>

#include "playback_graph.h"

namespace soundsgood::audio
{
    /**
     * Mezcla en `output` (canales 0 y 1, desde `start_sample`) los
     * `num_samples` samples del grafo que empiezan en `position`.
     * No reserva memoria ni bloquea: se puede llamar desde el hilo de audio.
     * También la usan las pruebas y la exportación para renderizar sin tarjeta de sonido.
     */
    void render_block(const playback_graph& graph,
                      std::int64_t position,
                      juce::AudioBuffer<float>& output,
                      int start_sample,
                      int num_samples) noexcept;
}
