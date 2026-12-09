#include "input_service.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <vector>

#include "audio/engine_error.h"
#include "audio/recording/recorder.h"

namespace soundsgood::audio
{
    /** Pasa los bloques del micrófono al recorder (hilo de audio de JUCE). */
    class input_service::callback final : public juce::AudioIODeviceCallback
    {
    public:
        explicit callback(recorder& target) : target_(target) {}

        void audioDeviceIOCallbackWithContext(const float* const* inputs, int num_inputs, float* const* outputs,
                                              int num_outputs, int num_samples,
                                              const juce::AudioIODeviceCallbackContext&) override
        {
            for (int c = 0; c < num_outputs; ++c)
                if (outputs[c] != nullptr)
                    juce::FloatVectorOperations::clear(outputs[c], num_samples);
            if (num_inputs > 0)
                target_.push(inputs, num_inputs, num_samples);
        }

        void audioDeviceAboutToStart(juce::AudioIODevice*) override {}
        void audioDeviceStopped() override {}

    private:
        recorder& target_;
    };

    input_service::input_service() = default;

    input_service::~input_service()
    {
        stop();
    }

    input_info input_service::start(recorder& target, bool simulated, const std::string& device_name)
    {
        stop();
        if (simulated)
            return start_simulated(target);

        manager_ = std::make_unique<juce::AudioDeviceManager>();
        juce::AudioDeviceManager::AudioDeviceSetup preferred;
        preferred.inputDeviceName = juce::String(device_name);
        const juce::String error =
            manager_->initialise(2, 0, nullptr, true, {}, device_name.empty() ? nullptr : &preferred);
        juce::AudioIODevice* device = manager_->getCurrentAudioDevice();
        const int channels = device != nullptr ? device->getActiveInputChannels().countNumberOfSetBits() : 0;
        if (error.isNotEmpty() || device == nullptr || channels == 0)
        {
            manager_.reset();
            throw engine_error("No se encontró un micrófono. Conecta uno y revisa que Windows le dé permiso a la app.");
        }

        callback_ = std::make_unique<callback>(target);
        manager_->addAudioCallback(callback_.get());

        return {(device->getName() + " (" + device->getTypeName() + ")").toStdString(), false,
                device->getCurrentSampleRate(), std::min(channels, 2)};
    }

    input_info input_service::start_simulated(recorder& target)
    {
        simulated_running_.store(true);
        simulated_thread_ = std::thread([this, &target] {
            constexpr int block = 480; // 10 ms
            constexpr double two_pi = 6.283185307179586;
            std::vector<float> samples(block);
            const float* channels[1] = {samples.data()};
            std::int64_t position = 0;
            auto next = std::chrono::steady_clock::now();

            while (simulated_running_.load())
            {
                for (int i = 0; i < block; ++i, ++position)
                {
                    const double t = static_cast<double>(position) / simulated_sample_rate;
                    // El volumen sube y baja dos veces por segundo, como una voz.
                    const double envelope = 0.35 + 0.25 * std::sin(two_pi * 2.0 * t);
                    samples[static_cast<size_t>(i)] =
                        static_cast<float>(envelope * std::sin(two_pi * simulated_frequency * t));
                }
                target.push(channels, 1, block);
                next += std::chrono::duration_cast<std::chrono::steady_clock::duration>(
                    std::chrono::duration<double>(block / simulated_sample_rate));
                std::this_thread::sleep_until(next);
            }
        });
        return {"Entrada simulada (tono de 440 Hz)", true, simulated_sample_rate, 1};
    }

    void input_service::stop()
    {
        if (simulated_running_.exchange(false) && simulated_thread_.joinable())
            simulated_thread_.join();

        if (manager_)
        {
            manager_->removeAudioCallback(callback_.get());
            manager_->closeAudioDevice();
            manager_.reset();
        }
        callback_.reset();
    }
}
