#pragma once
#include <juce_audio_basics/juce_audio_basics.h>

namespace soundsgood::audio
{
    /** Offline. Echo then reverb; tails are limited to the clip's duration. */
    void apply_clip_effects(juce::AudioBuffer<float>& buffer, int sample_rate,
                            double echo, double reverb);
}
