#pragma once

#include <atomic>
#include <memory>
#include <string>
#include <thread>

#include <juce_audio_devices/juce_audio_devices.h>

namespace soundsgood::audio
{
    struct output_info
    {
        std::string device_name;
        /** true si no hay tarjeta de sonido y se usa el reloj virtual. */
        bool virtual_device = false;
    };

    /**
     * Conecta un juce::AudioSource (que trabaja a `sample_rate`) con la salida de audio.
     *
     * Si no se puede abrir ninguna tarjeta de sonido (p. ej. en el servidor del CI)
     * o se pide `force_virtual`, usa un dispositivo virtual: un hilo que pide
     * bloques al ritmo del tiempo real y los descarta. Así el transporte avanza
     * igual aunque no se escuche nada.
     */
    class device_service
    {
    public:
        explicit device_service(double sample_rate);
        ~device_service();

        /**
         * `device_name`: la salida que se quiere (vacío = la predeterminada de
         * Windows). Si no se puede abrir, se usa la predeterminada.
         */
        output_info start(juce::AudioSource& source, bool force_virtual, const std::string& device_name = {});
        void stop();

    private:
        output_info start_virtual(juce::AudioSource& source, const std::string& reason);

        const double sample_rate_;
        juce::AudioSource* source_ = nullptr;

        std::unique_ptr<juce::AudioDeviceManager> manager_;
        juce::AudioSourcePlayer player_;
        std::unique_ptr<juce::ResamplingAudioSource> resampler_;

        std::thread virtual_thread_;
        std::atomic<bool> virtual_running_{false};
    };
}
