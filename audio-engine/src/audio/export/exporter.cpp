#include "exporter.h"

#include <algorithm>
#include <memory>
#include <utility>
#include <vector>

#include <juce_audio_formats/juce_audio_formats.h>

#include "audio/playback/timeline_renderer.h"
#include "core/model/project.h"

namespace soundsgood::audio
{
    namespace
    {
        constexpr int block_size = 8192;

        /** Duración (en samples) hasta la que el estimado codifica la mezcla completa. */
        constexpr std::int64_t estimate_whole_limit = 20 * core::project_sample_rate;
        /** Si la mezcla es más larga, se codifican estos tramos repartidos. */
        // Muchos tramos cortos: así no se "alinean" con una parte que se repite en el audio.
        constexpr int estimate_windows = 32;
        constexpr std::int64_t estimate_window_length = core::project_sample_rate / 2;

        struct range
        {
            std::int64_t start, length;
        };

        std::unique_ptr<juce::AudioFormat> make_format(export_format format)
        {
            switch (format)
            {
                case export_format::wav: return std::make_unique<juce::WavAudioFormat>();
                case export_format::flac: return std::make_unique<juce::FlacAudioFormat>();
                case export_format::ogg: return std::make_unique<juce::OggVorbisAudioFormat>();
            }
            throw engine_error("Formato de exportación desconocido.");
        }

        std::unique_ptr<juce::AudioFormatWriter> make_writer(const export_settings& settings,
                                                             std::unique_ptr<juce::OutputStream> stream)
        {
            const auto encoding = encoding_for(settings);
            const auto options = juce::AudioFormatWriterOptions{}
                                     .withSampleRate(core::project_sample_rate)
                                     .withNumChannels(export_channels)
                                     .withBitsPerSample(encoding.bits_per_sample)
                                     .withSampleFormat(encoding.floating_point
                                                           ? juce::AudioFormatWriterOptions::SampleFormat::floatingPoint
                                                           : juce::AudioFormatWriterOptions::SampleFormat::integral)
                                     .withQualityOptionIndex(encoding.quality_index);
            auto writer = make_format(settings.format)->createWriterFor(stream, options);
            if (writer == nullptr)
                throw engine_error("No se pudo preparar el archivo de audio.");
            return writer;
        }

        /**
         * Renderiza los tramos uno detrás de otro y los manda a `writer`. Avisa el
         * avance según los samples escritos y revisa `cancel` en cada bloque.
         */
        void write_ranges(const playback_graph& graph, const std::vector<range>& ranges,
                          juce::AudioFormatWriter& writer, const export_progress& progress,
                          const std::atomic<bool>* cancel)
        {
            std::int64_t total = 0;
            for (const auto& r : ranges)
                total += r.length;

            juce::AudioBuffer<float> buffer(export_channels, block_size);
            std::int64_t done = 0;
            double reported = -1;
            for (const auto& r : ranges)
            {
                for (std::int64_t offset = 0; offset < r.length; offset += block_size)
                {
                    if (cancel != nullptr && cancel->load(std::memory_order_relaxed))
                        throw export_cancelled();
                    const int n = static_cast<int>(std::min<std::int64_t>(block_size, r.length - offset));
                    render_block(graph, r.start + offset, buffer, 0, n);
                    if (!writer.writeFromAudioSampleBuffer(buffer, 0, n))
                        throw engine_error("No se pudo escribir el archivo de audio. Revisa que haya espacio en el disco.");
                    done += n;
                    // Como mucho unos 100 avisos por exportación.
                    const double fraction = static_cast<double>(done) / static_cast<double>(total);
                    if (progress && fraction - reported >= 0.01)
                    {
                        reported = fraction;
                        progress(fraction);
                    }
                }
            }
        }

        /**
         * Pasa todo a un MemoryOutputStream que no le pertenece al writer: OGG
         * escribe sus últimas páginas al destruirse, así que el tamaño se lee
         * después de soltar el writer.
         */
        class borrowed_stream : public juce::OutputStream
        {
        public:
            explicit borrowed_stream(juce::MemoryOutputStream& target) : target_(target) {}
            void flush() override { target_.flush(); }
            bool setPosition(juce::int64 position) override { return target_.setPosition(position); }
            juce::int64 getPosition() override { return target_.getPosition(); }
            bool write(const void* data, size_t bytes) override { return target_.write(data, bytes); }

        private:
            juce::MemoryOutputStream& target_;
        };

        std::int64_t encoded_size(const playback_graph& graph, const export_settings& settings,
                                  const std::vector<range>& ranges)
        {
            juce::MemoryOutputStream memory;
            {
                auto writer = make_writer(settings, std::make_unique<borrowed_stream>(memory));
                write_ranges(graph, ranges, *writer, {}, nullptr);
            }
            return static_cast<std::int64_t>(memory.getDataSize());
        }
    }

    export_encoding encoding_for(const export_settings& settings)
    {
        const int level = static_cast<int>(settings.quality);
        switch (settings.format)
        {
            case export_format::wav:
                return level == 0 ? export_encoding{16, false, 0}
                     : level == 1 ? export_encoding{24, false, 0}
                                  : export_encoding{32, true, 0};
            case export_format::flac:
                // Compresión 5 es la de siempre de FLAC; 8 es la más alta (mismo audio, archivo más chico).
                return level == 0 ? export_encoding{16, false, 5}
                     : level == 1 ? export_encoding{24, false, 5}
                                  : export_encoding{24, false, 8};
            case export_format::ogg:
                // Índices de OggVorbisAudioFormat::getQualityOptions(): 4 = 128, 6 = 192 y 8 = 256 kbps.
                return export_encoding{16, false, level == 0 ? 4 : level == 1 ? 6 : 8};
        }
        throw engine_error("Formato de exportación desconocido.");
    }

    std::int64_t export_mix(const playback_graph& graph, const export_settings& settings,
                            const juce::File& destination, const export_progress& progress,
                            const std::atomic<bool>& cancel)
    {
        if (graph.length <= 0)
            throw engine_error("El proyecto está vacío: no hay nada que exportar.");
        if (!destination.getParentDirectory().createDirectory())
            throw engine_error("No se pudo crear la carpeta donde se guarda el archivo.");

        const auto partial = destination.getSiblingFile(destination.getFileName() + ".part");
        partial.deleteFile();
        try
        {
            auto stream = std::make_unique<juce::FileOutputStream>(partial);
            if (!stream->openedOk())
                throw engine_error("No se pudo crear el archivo. Revisa que la carpeta exista y tengas permiso de escribir ahí.");
            auto writer = make_writer(settings, std::move(stream));
            write_ranges(graph, {{0, graph.length}}, *writer, progress, &cancel);
            // Cerrar el writer termina el archivo (encabezados de WAV, último bloque de FLAC/OGG).
            writer.reset();
        }
        catch (...)
        {
            partial.deleteFile();
            throw;
        }

        if (!partial.moveFileTo(destination))
        {
            partial.deleteFile();
            throw engine_error("No se pudo guardar el archivo. Puede que esté abierto en otra aplicación.");
        }
        if (progress)
            progress(1.0);
        return destination.getSize();
    }

    std::int64_t estimate_export_size(const playback_graph& graph, const export_settings& settings)
    {
        if (graph.length <= 0)
            return 0;

        if (settings.format == export_format::wav)
        {
            // 44 bytes de encabezado (un poco más con 32 bits flotante) + las muestras.
            const auto encoding = encoding_for(settings);
            return 44 + graph.length * export_channels * (encoding.bits_per_sample / 8);
        }

        if (graph.length <= estimate_whole_limit)
            return encoded_size(graph, settings, {{0, graph.length}});

        // Tramos repartidos de forma pareja: el primero al inicio y el último al final.
        std::vector<range> ranges;
        const auto last_start = graph.length - estimate_window_length;
        for (int i = 0; i < estimate_windows; ++i)
            ranges.push_back({last_start * i / (estimate_windows - 1), estimate_window_length});
        const auto sampled = encoded_size(graph, settings, ranges);
        const auto sampled_length = estimate_window_length * estimate_windows;
        return static_cast<std::int64_t>(static_cast<double>(sampled) * static_cast<double>(graph.length)
                                         / static_cast<double>(sampled_length));
    }
}
