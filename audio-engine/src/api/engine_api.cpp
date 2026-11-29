#include "engine_api.h"

#include <juce_core/juce_core.h>

#ifndef SOUNDSGOOD_VERSION
#error "SOUNDSGOOD_VERSION debe definirse desde CMake"
#endif

namespace soundsgood::api
{
    engine_version get_version()
    {
        return {
            SOUNDSGOOD_VERSION,
            juce::SystemStats::getJUCEVersion().toStdString()
        };
    }
}
