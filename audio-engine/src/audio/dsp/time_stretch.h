#pragma once
#include <juce_audio_basics/juce_audio_basics.h>

namespace soundsgood::audio
{
    /** Procesamiento offline: solo en un trabajador, nunca desde el callback. */
    juce::AudioBuffer<float> stretch_audio(const juce::AudioBuffer<float>& input,
                                          int sample_rate, double speed);
}
