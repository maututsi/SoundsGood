#include "audio_decoder.h"

#include <cmath>
#include <limits>

#include <juce_audio_formats/juce_audio_formats.h>

#include "audio/engine_error.h"

namespace soundsgood::audio
{
    std::vector<float> resample_channel(const float* input, std::int64_t length, double from_rate, double to_rate)
    {
        const double ratio = from_rate / to_rate; // samples de entrada por cada sample de salida
        const auto out_length = static_cast<std::int64_t>(std::llround(static_cast<double>(length) / ratio));

        juce::WindowedSincInterpolator interpolator;

        // El interpolador responde con un retraso de `latency` samples de entrada:
        // se generan samples de más al principio y se descartan.
        const double latency_in = interpolator.getBaseLatency();
        const auto skip = static_cast<std::int64_t>(std::llround(latency_in / ratio));

        // Entrada con ceros al final para que el interpolador pueda leer más allá del último sample.
        const auto padding = static_cast<std::int64_t>(std::ceil(latency_in)) + 64;
        std::vector<float> padded(static_cast<size_t>(length + padding), 0.0f);
        std::copy(input, input + length, padded.begin());

        std::vector<float> output(static_cast<size_t>(out_length + skip));
        interpolator.process(ratio, padded.data(), output.data(), static_cast<int>(output.size()));

        output.erase(output.begin(), output.begin() + skip);
        output.resize(static_cast<size_t>(out_length));
        return output;
    }

    decoded_audio decode_file(const juce::File& file, double target_sample_rate)
    {
        const auto name = file.getFileName().toStdString();

        if (!file.existsAsFile())
            throw engine_error("No se encontró el archivo " + name + ".");

        // Un AudioFormatManager por llamada: así varias importaciones pueden decodificar en paralelo.
        juce::AudioFormatManager formats;
        formats.registerBasicFormats();

        std::unique_ptr<juce::AudioFormatReader> reader(formats.createReaderFor(file));
        if (reader == nullptr)
            throw engine_error("No se pudo abrir " + name + ". Usa un archivo WAV, FLAC, OGG, AIFF o MP3.");

        const auto source_length = reader->lengthInSamples;
        if (source_length <= 0 || reader->numChannels == 0 || reader->sampleRate <= 0)
            throw engine_error("El archivo " + name + " no tiene audio.");

        if (source_length > std::numeric_limits<int>::max())
            throw engine_error("El archivo " + name + " es demasiado largo.");

        const int in_channels = static_cast<int>(reader->numChannels);
        const int out_channels = in_channels == 1 ? 1 : 2;

        juce::AudioBuffer<float> raw(in_channels, static_cast<int>(source_length));
        if (!reader->read(&raw, 0, static_cast<int>(source_length), 0, true, true))
            throw engine_error("No se pudo leer el audio de " + name + ".");

        decoded_audio result;
        result.channels = out_channels;
        result.original_sample_rate = reader->sampleRate;
        result.format_name = reader->getFormatName().toStdString();

        if (std::abs(reader->sampleRate - target_sample_rate) < 0.5)
        {
            auto buffer = std::make_shared<juce::AudioBuffer<float>>(out_channels, static_cast<int>(source_length));
            for (int ch = 0; ch < out_channels; ++ch)
                buffer->copyFrom(ch, 0, raw, ch, 0, static_cast<int>(source_length));
            result.length = source_length;
            result.buffer = std::move(buffer);
            return result;
        }

        std::vector<std::vector<float>> channels;
        for (int ch = 0; ch < out_channels; ++ch)
            channels.push_back(resample_channel(raw.getReadPointer(ch), source_length, reader->sampleRate, target_sample_rate));

        const auto length = static_cast<int>(channels.front().size());
        auto buffer = std::make_shared<juce::AudioBuffer<float>>(out_channels, length);
        for (int ch = 0; ch < out_channels; ++ch)
            buffer->copyFrom(ch, 0, channels[static_cast<size_t>(ch)].data(), length);

        result.length = length;
        result.buffer = std::move(buffer);
        return result;
    }
}
