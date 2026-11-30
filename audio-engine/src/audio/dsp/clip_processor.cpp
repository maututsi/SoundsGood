#include "clip_processor.h"

#include <algorithm>
#include <cmath>
#include <stdexcept>

namespace soundsgood::audio
{
    clip_processing prepare_clip_processing(double gain_db, std::int64_t fade_in,
                                             std::int64_t fade_out, std::int64_t length,
                                             fade_curve curve)
    {
        if (!std::isfinite(gain_db) || gain_db < -60 || gain_db > 24)
            throw std::invalid_argument("El volumen debe estar entre -60 y +24 dB");
        if (length <= 0 || fade_in < 0 || fade_out < 0 || fade_in > length || fade_out > length)
            throw std::invalid_argument("El desvanecimiento debe estar dentro del clip");
        if (curve != fade_curve::linear && curve != fade_curve::smooth)
            throw std::invalid_argument("Curva de desvanecimiento inválida");
        return {static_cast<float>(std::pow(10.0, gain_db / 20.0)), fade_in, fade_out, curve};
    }

    float clip_envelope(const clip_processing& settings, std::int64_t position,
                        std::int64_t length) noexcept
    {
        if (position < 0 || position >= length) return 0;
        const auto ramp = [&](std::int64_t distance, std::int64_t duration) {
            if (duration == 0 || distance >= duration) return 1.0f;
            if (duration == 1) return 0.0f;
            const float t = static_cast<float>(static_cast<double>(distance) / (duration - 1));
            return settings.curve == fade_curve::smooth ? t * t * (3.0f - 2.0f * t) : t;
        };
        return settings.gain * ramp(position, settings.fade_in)
                             * ramp(length - 1 - position, settings.fade_out);
    }

    void process_clip_block(juce::AudioBuffer<float>& buffer, int start, int count,
                            std::int64_t position, std::int64_t length,
                            const clip_processing& settings) noexcept
    {
        if (start < 0 || count < 0 || start > buffer.getNumSamples()
            || count > buffer.getNumSamples() - start) return;
        for (int i = 0; i < count; ++i)
        {
            // Evita desbordamiento para bloques fuera del rango válido del clip.
            const float gain = position < 0 || position >= length || i >= length - position
                ? 0.0f : clip_envelope(settings, position + i, length);
            for (int channel = 0; channel < buffer.getNumChannels(); ++channel)
                buffer.getWritePointer(channel)[start + i] *= gain;
        }
    }
}
