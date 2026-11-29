#pragma once

#include <string>

// Fachada pública del motor. El addon de N-API y las pruebas usan solo esta capa;
// no debe incluir tipos de N-API.
namespace soundsgood::api
{
    struct engine_version
    {
        std::string engine; // versión del motor, p. ej. "0.1.0" (project() de CMake)
        std::string juce;   // versión de JUCE, p. ej. "JUCE v9.0.3"
    };

    engine_version get_version();
}
