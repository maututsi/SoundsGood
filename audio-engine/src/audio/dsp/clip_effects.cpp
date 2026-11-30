#include "clip_effects.h"
#include <cmath>
#include <stdexcept>
#include <vector>

namespace soundsgood::audio
{
    void apply_clip_effects(juce::AudioBuffer<float>& buffer, int sample_rate,
                            double echo, double reverb)
    {
        if (sample_rate <= 0 || buffer.getNumChannels() < 1 || buffer.getNumChannels() > 2
            || !std::isfinite(echo) || echo < 0 || echo > 1
            || !std::isfinite(reverb) || reverb < 0 || reverb > 1)
            throw std::invalid_argument("Parámetros de efectos inválidos");
        if (echo > 0)
        {
            const int delay = std::max(1, static_cast<int>(std::round(sample_rate * 0.3)));
            std::vector<float> line(static_cast<std::size_t>(delay));
            for (int channel = 0; channel < buffer.getNumChannels(); ++channel)
            {
                std::fill(line.begin(), line.end(), 0.0f);
                auto* samples = buffer.getWritePointer(channel);
                for (int i = 0; i < buffer.getNumSamples(); ++i)
                {
                    auto& delayed = line[static_cast<std::size_t>(i % delay)];
                    const float dry = samples[i];
                    samples[i] = dry + static_cast<float>(echo) * delayed;
                    delayed = dry + 0.4f * delayed;
                }
            }
        }
        if (reverb > 0)
        {
            juce::Reverb processor;
            processor.setSampleRate(sample_rate);
            juce::Reverb::Parameters settings;
            settings.roomSize = 0.65f;
            settings.damping = 0.5f;
            settings.wetLevel = static_cast<float>(reverb) * 0.35f;
            settings.dryLevel = 1.0f;
            settings.width = 1.0f;
            settings.freezeMode = 0.0f;
            processor.setParameters(settings);
            processor.reset();
            if (buffer.getNumChannels() == 1)
                processor.processMono(buffer.getWritePointer(0), buffer.getNumSamples());
            else
                processor.processStereo(buffer.getWritePointer(0), buffer.getWritePointer(1), buffer.getNumSamples());
        }
    }
}
