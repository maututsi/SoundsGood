#pragma once

#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>

namespace soundsgood::audio
{
    /**
     * Picos para dibujar la forma de onda: por cada bloque de `samples_per_peak`
     * samples regresa el mínimo y el máximo de todos los canales, intercalados
     * [min0, max0, min1, max1, …]. El último bloque puede ser más corto.
     */
    std::vector<float> compute_peaks(const juce::AudioBuffer<float>& buffer, int samples_per_peak);
}
