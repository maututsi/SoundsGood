#include <iostream>
#include <string>
#include <juce_audio_devices/juce_audio_devices.h>

int main(int argc, char* argv[])
{
    if (argc < 2)
    {
        std::cerr << "Uso: soundsgood-engine <comando>" << '\n';
        return 1;
    }

    std::string arg = argv[1];

    if (arg == "init")
    {
        juce::ScopedJuceInitialiser_GUI juce_initialiser;
        juce::AudioDeviceManager device_manager;

        juce::String error = device_manager.initialiseWithDefaultDevices(0, 2);

        if (error.isNotEmpty())
        {
            std::cerr << error << '\n';
            return 1;
        }

        std::cout << juce::SystemStats::getJUCEVersion() << " inicializado correctamente!" << std::endl;

        if (auto* device = device_manager.getCurrentAudioDevice())
        {
            std::cout << "Dispositivo de salida: " << device->getName()
                      << " (" << device->getTypeName() << ")" << std::endl;
        }

        device_manager.closeAudioDevice();
    }
}
