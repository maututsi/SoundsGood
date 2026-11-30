#pragma once

#include <string>
#include <vector>

namespace soundsgood::audio
{
    /** Dispositivos de audio que hay en la computadora (Configuración → Audio y micrófono). */
    struct device_list
    {
        /** Tipo de dispositivo de JUCE que se usa, p. ej. "Windows Audio". Vacío si no hay ninguno. */
        std::string type_name;
        std::vector<std::string> outputs;
        std::vector<std::string> inputs;
        /** El que usa Windows por defecto (vacío si no hay). */
        std::string default_output;
        std::string default_input;
    };

    /**
     * Busca las salidas y entradas del primer tipo de dispositivo que tenga
     * alguna (en Windows, "Windows Audio"; el mismo que abre JUCE por defecto).
     * Hilo principal. Sin tarjeta de sonido (p. ej. en el CI) regresa listas vacías.
     */
    device_list list_devices();

    /** true si `name` está en `names`. */
    bool contains_device(const std::vector<std::string>& names, const std::string& name);
}
