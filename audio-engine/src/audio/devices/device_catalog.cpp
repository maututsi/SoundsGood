#include "device_catalog.h"

#include <algorithm>

#include <juce_audio_devices/juce_audio_devices.h>

namespace soundsgood::audio
{
    namespace
    {
        std::vector<std::string> to_strings(const juce::StringArray& names)
        {
            std::vector<std::string> result;
            result.reserve(static_cast<size_t>(names.size()));
            for (const auto& name : names)
                result.push_back(name.toStdString());
            return result;
        }

        std::string name_at(const std::vector<std::string>& names, int index)
        {
            return index >= 0 && index < static_cast<int>(names.size()) ? names[static_cast<size_t>(index)]
                                                                       : std::string{};
        }
    }

    device_list list_devices()
    {
        // Un manager aparte solo para buscar: no abre ningún dispositivo.
        juce::AudioDeviceManager manager;
        device_list result;

        for (auto* type : manager.getAvailableDeviceTypes())
        {
            type->scanForDevices();
            auto outputs = to_strings(type->getDeviceNames(false));
            auto inputs = to_strings(type->getDeviceNames(true));
            if (outputs.empty() && inputs.empty())
                continue;

            result.type_name = type->getTypeName().toStdString();
            result.default_output = name_at(outputs, type->getDefaultDeviceIndex(false));
            result.default_input = name_at(inputs, type->getDefaultDeviceIndex(true));
            result.outputs = std::move(outputs);
            result.inputs = std::move(inputs);
            break;
        }
        return result;
    }

    bool contains_device(const std::vector<std::string>& names, const std::string& name)
    {
        return std::find(names.begin(), names.end(), name) != names.end();
    }
}
