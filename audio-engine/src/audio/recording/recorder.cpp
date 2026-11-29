#include "recorder.h"

#include <algorithm>
#include <cmath>
#include <thread>

#include "audio/engine_error.h"

namespace soundsgood::audio
{
    recorder::recorder(double fifo_seconds) : fifo_seconds_(fifo_seconds) {}

    recorder::~recorder()
    {
        stop();
    }

    void recorder::start(const juce::File& file, double sample_rate, int channels)
    {
        stop();
        if (sample_rate <= 0 || channels < 1 || channels > 2)
            throw engine_error("Configuración de grabación inválida.");

        if (!file.getParentDirectory().createDirectory())
            throw engine_error("No se pudo crear la carpeta de las grabaciones.");
        file.deleteFile();

        auto file_stream = std::make_unique<juce::FileOutputStream>(file);
        if (!file_stream->openedOk())
            throw engine_error("No se pudo crear el archivo de la grabación.");
        std::unique_ptr<juce::OutputStream> stream = std::move(file_stream);

        // 32 bits flotante: guarda exactamente lo que entra y no recorta picos.
        const auto options = juce::AudioFormatWriterOptions{}
                                 .withSampleRate(sample_rate)
                                 .withNumChannels(channels)
                                 .withBitsPerSample(32)
                                 .withSampleFormat(juce::AudioFormatWriterOptions::SampleFormat::floatingPoint);
        auto writer = juce::WavAudioFormat().createWriterFor(stream, options);
        if (writer == nullptr)
            throw engine_error("No se pudo preparar el archivo de la grabación.");

        if (!thread_.isThreadRunning())
            thread_.startThread();

        const int fifo_samples = std::max(4096, static_cast<int>(sample_rate * fifo_seconds_));
        writer_ = std::make_unique<juce::AudioFormatWriter::ThreadedWriter>(writer.release(), thread_, fifo_samples);

        sample_rate_ = sample_rate;
        channels_ = channels;
        recorded_.store(0);
        dropped_.store(0);
        level_.store(0.0f);
        accepting_.store(true);
    }

    float recorder::block_rms(const float* const* channels, int num_channels, int num_samples) noexcept
    {
        if (num_channels <= 0 || num_samples <= 0)
            return 0.0f;
        double sum = 0;
        for (int c = 0; c < num_channels; ++c)
        {
            if (channels[c] == nullptr)
                continue;
            for (int i = 0; i < num_samples; ++i)
                sum += static_cast<double>(channels[c][i]) * channels[c][i];
        }
        return static_cast<float>(std::sqrt(sum / (static_cast<double>(num_channels) * num_samples)));
    }

    void recorder::push(const float* const* channels, int num_channels, int num_samples) noexcept
    {
        if (num_samples <= 0 || num_channels <= 0)
            return;

        // Se anuncia antes de revisar accepting_: así stop() sabe que hay que esperar.
        pushing_.fetch_add(1);
        if (accepting_.load())
        {
            // Siempre 1 o 2 canales: el arreglo de punteros vive en la pila.
            const float* data[2] = {channels[0], num_channels >= 2 ? channels[1] : channels[0]};

            if (writer_->write(data, num_samples))
                recorded_.fetch_add(num_samples);
            else
                dropped_.fetch_add(num_samples);

            level_.store(block_rms(data, channels_, num_samples));
        }
        pushing_.fetch_sub(1);
    }

    void recorder::stop()
    {
        accepting_.store(false);
        while (pushing_.load() != 0)
            std::this_thread::yield();

        // Destruir el ThreadedWriter escribe lo que quedó en la FIFO y cierra el archivo.
        writer_.reset();
        level_.store(0.0f);
        if (thread_.isThreadRunning())
            thread_.stopThread(2000);
    }
}
