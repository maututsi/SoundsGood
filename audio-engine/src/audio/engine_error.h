#pragma once

#include <stdexcept>
#include <string>

namespace soundsgood
{
    /** Error con un mensaje en español apto para mostrarse en la app. */
    class engine_error : public std::runtime_error
    {
    public:
        explicit engine_error(const std::string& message) : std::runtime_error(message) {}
    };
}
