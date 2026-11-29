#include "waveform_peaks.h"

#include <algorithm>
#include <stdexcept>

namespace soundsgood::audio
{
    std::vector<float> compute_peaks(const juce::AudioBuffer<float>& buffer, int samples_per_peak)
    {
        if (samples_per_peak < 1)
            throw std::invalid_argument("samples_per_peak debe ser al menos 1");

        const int length = buffer.getNumSamples();
        const int blocks = (length + samples_per_peak - 1) / samples_per_peak;

        std::vector<float> peaks;
        peaks.reserve(static_cast<size_t>(blocks) * 2);

        for (int block = 0; block < blocks; ++block)
        {
            const int start = block * samples_per_peak;
            const int count = std::min(samples_per_peak, length - start);
            float low = 0.0f;
            float high = 0.0f;
            bool first = true;

            for (int ch = 0; ch < buffer.getNumChannels(); ++ch)
            {
                const auto range = juce::FloatVectorOperations::findMinAndMax(buffer.getReadPointer(ch, start), count);
                low = first ? range.getStart() : std::min(low, range.getStart());
                high = first ? range.getEnd() : std::max(high, range.getEnd());
                first = false;
            }

            peaks.push_back(low);
            peaks.push_back(high);
        }
        return peaks;
    }
}
