#pragma once

#include <atomic>
#include <memory>
#include <string>
#include <thread>

#include <juce_audio_devices/juce_audio_devices.h>

namespace soundsgood::audio
{
    class recorder;

    struct input_info
    {
        std::string device_name;
        /** true si es la entrada simulada (un tono generado, para las pruebas). */
        bool simulated = false;
        double sample_rate = 0;
        /** 1 o 2. */
        int channels = 0;
    };

    /**
     * Abre el micrófono (con su propio juce::AudioDeviceManager, aparte de la
     * salida) y manda cada bloque al recorder. Solo está abierto mientras se graba,
     * para que Windows no muestre el micrófono en uso todo el tiempo.
     *
     * Con `simulated` no toca ningún dispositivo: un hilo genera un tono de 440 Hz
     * (con el volumen subiendo y bajando, para que el nivel cambie) al ritmo del
     * tiempo real. Así las pruebas E2E y el CI graban sin micrófono.
     */
    class input_service
    {
    public:
        static constexpr double simulated_sample_rate = 48000.0;
        static constexpr double simulated_frequency = 440.0;

        input_service();
        ~input_service();
        input_service(const input_service&) = delete;
        input_service& operator=(const input_service&) = delete;

        /**
         * Hilo principal. `device_name`: el micrófono que se quiere (vacío = el
         * predeterminado de Windows; si no se puede abrir, se usa el predeterminado).
         * Lanza engine_error si no hay micrófono.
         */
        input_info start(recorder& target, bool simulated, const std::string& device_name = {});
        void stop();
        bool running() const { return manager_ != nullptr || simulated_running_.load(); }

    private:
        class callback;

        input_info start_simulated(recorder& target);

        std::unique_ptr<juce::AudioDeviceManager> manager_;
        std::unique_ptr<callback> callback_;

        std::thread simulated_thread_;
        std::atomic<bool> simulated_running_{false};
    };
}
