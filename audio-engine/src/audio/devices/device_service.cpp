#include "device_service.h"

#include <chrono>
#include <cmath>

namespace soundsgood::audio
{
    namespace
    {
        constexpr int virtual_block_size = 512;
    }

    device_service::device_service(double sample_rate) : sample_rate_(sample_rate) {}

    device_service::~device_service()
    {
        stop();
    }

    output_info device_service::start(juce::AudioSource& source, bool force_virtual, const std::string& device_name)
    {
        stop();
        source_ = &source;

        if (force_virtual)
            return start_virtual(source, "pedido por SOUNDSGOOD_AUDIO_DEVICE=virtual");

        manager_ = std::make_unique<juce::AudioDeviceManager>();

        juce::AudioDeviceManager::AudioDeviceSetup preferred;
        preferred.sampleRate = sample_rate_;
        preferred.bufferSize = 512;
        preferred.outputDeviceName = juce::String(device_name);

        const juce::String error = manager_->initialise(0, 2, nullptr, true, {}, &preferred);
        juce::AudioIODevice* device = manager_->getCurrentAudioDevice();
        if (error.isNotEmpty() || device == nullptr)
        {
            manager_.reset();
            return start_virtual(source, error.isNotEmpty() ? error.toStdString() : "no hay dispositivo de salida");
        }

        // Si la tarjeta no acepta la frecuencia del proyecto, se convierte al vuelo.
        const double device_rate = device->getCurrentSampleRate();
        if (std::abs(device_rate - sample_rate_) > 0.5)
        {
            resampler_ = std::make_unique<juce::ResamplingAudioSource>(&source, false, 2);
            resampler_->setResamplingRatio(sample_rate_ / device_rate);
            player_.setSource(resampler_.get());
        }
        else
        {
            player_.setSource(&source);
        }
        manager_->addAudioCallback(&player_);

        return {(device->getName() + " (" + device->getTypeName() + ")").toStdString(), false};
    }

    output_info device_service::start_virtual(juce::AudioSource& source, const std::string& reason)
    {
        source.prepareToPlay(virtual_block_size, sample_rate_);
        virtual_running_.store(true);

        virtual_thread_ = std::thread([this, &source] {
            juce::AudioBuffer<float> buffer(2, virtual_block_size);
            const auto block = std::chrono::duration<double>(virtual_block_size / sample_rate_);
            auto next = std::chrono::steady_clock::now();

            while (virtual_running_.load())
            {
                juce::AudioSourceChannelInfo info(&buffer, 0, virtual_block_size);
                source.getNextAudioBlock(info);
                next += std::chrono::duration_cast<std::chrono::steady_clock::duration>(block);
                std::this_thread::sleep_until(next);
            }
        });

        return {"Salida virtual (" + reason + ")", true};
    }

    void device_service::stop()
    {
        if (virtual_running_.exchange(false))
        {
            if (virtual_thread_.joinable())
                virtual_thread_.join();
            if (source_ != nullptr)
                source_->releaseResources();
        }

        if (manager_)
        {
            manager_->removeAudioCallback(&player_);
            player_.setSource(nullptr);
            manager_->closeAudioDevice();
            manager_.reset();
        }
        resampler_.reset();
        source_ = nullptr;
    }
}
