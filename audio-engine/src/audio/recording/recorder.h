#pragma once

#include <atomic>
#include <cstdint>
#include <memory>

#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_core/juce_core.h>

namespace soundsgood::audio
{
    /**
     * Graba bloques de audio a un WAV (32 bits flotante) sin bloquear al hilo de audio.
     *
     * - El hilo de audio llama a push(): copia el bloque a una FIFO, mide su nivel
     *   RMS y nunca reserva memoria, bloquea ni toca el disco.
     * - Un hilo aparte (juce::TimeSliceThread) vacía la FIFO al archivo.
     * - start() y stop() se llaman desde el hilo principal.
     *
     * No sabe de dónde viene el audio: el micrófono, la entrada simulada de las
     * pruebas E2E o bloques sintéticos en las pruebas de C++.
     */
    class recorder
    {
    public:
        /** `fifo_seconds`: cuánto audio cabe en la FIFO antes de perder bloques. */
        explicit recorder(double fifo_seconds = 4.0);
        ~recorder();
        recorder(const recorder&) = delete;
        recorder& operator=(const recorder&) = delete;

        /**
         * Hilo principal: crea el archivo y empieza a aceptar bloques.
         * `channels` es 1 o 2. Lanza engine_error si no se puede crear el archivo.
         */
        void start(const juce::File& file, double sample_rate, int channels);

        /**
         * Hilo de audio. Si hay menos canales que los del archivo, el último se
         * repite; si hay más, se ignoran. Si no está grabando, no hace nada.
         */
        void push(const float* const* channels, int num_channels, int num_samples) noexcept;

        /** Hilo principal: deja de aceptar bloques, escribe lo pendiente y cierra el archivo. */
        void stop();

        bool recording() const noexcept { return accepting_.load(); }
        /** Samples escritos en la FIFO desde start() (por canal). */
        std::int64_t recorded() const noexcept { return recorded_.load(); }
        /** Samples que no cupieron en la FIFO y se perdieron. */
        std::int64_t dropped() const noexcept { return dropped_.load(); }
        /** Nivel RMS del último bloque (0 – 1). */
        float level() const noexcept { return level_.load(); }
        double sample_rate() const noexcept { return sample_rate_; }
        int channels() const noexcept { return channels_; }

        /** RMS de un bloque, sobre todos sus canales. */
        static float block_rms(const float* const* channels, int num_channels, int num_samples) noexcept;

    private:
        const double fifo_seconds_;
        juce::TimeSliceThread thread_{"soundsgood-recorder"};
        std::unique_ptr<juce::AudioFormatWriter::ThreadedWriter> writer_;

        double sample_rate_ = 0;
        int channels_ = 0;

        std::atomic<bool> accepting_{false};
        /** Llamadas a push() en curso: stop() espera a que lleguen a cero antes de cerrar. */
        std::atomic<int> pushing_{0};
        std::atomic<std::int64_t> recorded_{0};
        std::atomic<std::int64_t> dropped_{0};
        std::atomic<float> level_{0.0f};
    };
}
