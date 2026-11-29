#include "test_signals.h"

#include <cmath>
#include <stdexcept>

#include <juce_audio_formats/juce_audio_formats.h>

namespace soundsgood::test
{
    juce::AudioBuffer<float> sine(int channels, int length, double frequency, double sample_rate, float amplitude)
    {
        juce::AudioBuffer<float> buffer(channels, length);
        for (int ch = 0; ch < channels; ++ch)
            for (int i = 0; i < length; ++i)
                buffer.setSample(ch, i, amplitude * static_cast<float>(std::sin(2.0 * juce::MathConstants<double>::pi * frequency * i / sample_rate)));
        return buffer;
    }

    juce::AudioBuffer<float> impulse(int channels, int length, int position)
    {
        juce::AudioBuffer<float> buffer(channels, length);
        buffer.clear();
        for (int ch = 0; ch < channels; ++ch)
            buffer.setSample(ch, position, 1.0f);
        return buffer;
    }

    juce::AudioBuffer<float> ramp(int channels, int length)
    {
        juce::AudioBuffer<float> buffer(channels, length);
        for (int ch = 0; ch < channels; ++ch)
            for (int i = 0; i < length; ++i)
                buffer.setSample(ch, i, static_cast<float>(i + 1) / static_cast<float>(length) * (ch == 0 ? 1.0f : -1.0f));
        return buffer;
    }

    void write_audio(const juce::File& file, const juce::AudioBuffer<float>& buffer, double sample_rate,
                     file_format format, int bits_per_sample)
    {
        std::unique_ptr<juce::AudioFormat> codec;
        switch (format)
        {
            case file_format::wav: codec = std::make_unique<juce::WavAudioFormat>(); break;
            case file_format::flac: codec = std::make_unique<juce::FlacAudioFormat>(); break;
            case file_format::ogg: codec = std::make_unique<juce::OggVorbisAudioFormat>(); break;
        }

        file.deleteFile();
        auto file_stream = std::make_unique<juce::FileOutputStream>(file);
        if (!file_stream->openedOk())
            throw std::runtime_error("No se pudo crear " + file.getFullPathName().toStdString());
        std::unique_ptr<juce::OutputStream> stream = std::move(file_stream);

        const auto options = juce::AudioFormatWriterOptions{}
                                 .withSampleRate(sample_rate)
                                 .withNumChannels(buffer.getNumChannels())
                                 .withBitsPerSample(bits_per_sample);
        auto writer = codec->createWriterFor(stream, options);
        if (writer == nullptr)
            throw std::runtime_error("El formato no acepta esa configuración");
        if (!writer->writeFromAudioSampleBuffer(buffer, 0, buffer.getNumSamples()))
            throw std::runtime_error("No se pudo escribir el audio");
    }

    int rising_zero_crossings(const float* samples, int length)
    {
        int count = 0;
        for (int i = 1; i < length; ++i)
            if (samples[i - 1] < 0.0f && samples[i] >= 0.0f)
                ++count;
        return count;
    }

    float rms(const float* samples, int length)
    {
        double sum = 0;
        for (int i = 0; i < length; ++i)
            sum += static_cast<double>(samples[i]) * samples[i];
        return static_cast<float>(std::sqrt(sum / length));
    }

    temp_dir::temp_dir()
        : path(juce::File::getSpecialLocation(juce::File::tempDirectory)
                   .getNonexistentChildFile("soundsgood-test", "", false))
    {
        path.createDirectory();
    }

    temp_dir::~temp_dir()
    {
        path.deleteRecursively();
    }
}
