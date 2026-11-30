#include "time_stretch.h"
#include <SoundTouchDLL.h>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <vector>

namespace soundsgood::audio
{
    juce::AudioBuffer<float> stretch_audio(const juce::AudioBuffer<float>& input, int rate, double speed)
    {
        const int channels = input.getNumChannels(), frames = input.getNumSamples();
        if (!std::isfinite(speed) || speed < 0.5 || speed > 2 || rate <= 0
            || channels < 1 || channels > 2 || frames <= 0)
            throw std::invalid_argument("Parámetros de velocidad inválidos");
        const double expected = std::round(frames / speed);
        if (expected > std::numeric_limits<int>::max()) throw std::invalid_argument("Audio demasiado largo");
        if (speed == 1) return juce::AudioBuffer<float>(input);
        struct owner
        {
            HANDLE handle = soundtouch_createInstance();
            ~owner() { if (handle) soundtouch_destroyInstance(handle); }
        } processor;
        if (!processor.handle || !soundtouch_setChannels(processor.handle, channels)
            || !soundtouch_setSampleRate(processor.handle, rate)) throw std::runtime_error("No se pudo iniciar SoundTouch");
        soundtouch_setTempo(processor.handle, static_cast<float>(speed));
        juce::AudioBuffer<float> output(channels, static_cast<int>(expected));
        output.clear();
        std::vector<float> interleaved(4096 * channels), ready(4096 * channels);
        int written = 0;
        auto receive = [&] {
            unsigned count;
            while ((count = soundtouch_receiveSamples(processor.handle, ready.data(), 4096)) != 0)
                for (unsigned i = 0; i < count; ++i, ++written)
                    if (written < output.getNumSamples())
                        for (int ch = 0; ch < channels; ++ch) output.setSample(ch, written, ready[i * channels + ch]);
        };
        for (int offset = 0; offset < frames; offset += 4096)
        {
            const int count = std::min(4096, frames - offset);
            for (int i = 0; i < count; ++i)
                for (int ch = 0; ch < channels; ++ch) interleaved[i * channels + ch] = input.getSample(ch, offset + i);
            if (!soundtouch_putSamples(processor.handle, interleaved.data(), count)) throw std::runtime_error("Falló el procesamiento de velocidad");
            receive();
        }
        if (!soundtouch_flush(processor.handle)) throw std::runtime_error("No se pudo terminar el procesamiento");
        receive();
        return output;
    }
}
