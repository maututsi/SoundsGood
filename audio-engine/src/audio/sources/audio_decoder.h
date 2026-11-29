#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>
#include <juce_core/juce_core.h>

namespace soundsgood::audio
{
    struct decoded_audio
    {
        /** Muestras ya convertidas a la frecuencia pedida. Nunca cambian después de decodificar. */
        std::shared_ptr<const juce::AudioBuffer<float>> buffer;
        /** 1 (mono) o 2 (estéreo). Los archivos con más canales se reducen a los dos primeros. */
        int channels = 0;
        std::int64_t length = 0;
        double original_sample_rate = 0;
        std::string format_name;
    };

    /**
     * Decodifica un archivo de audio (WAV, AIFF, FLAC, OGG o MP3) y lo convierte
     * a `target_sample_rate`. Es seguro llamarla desde cualquier hilo.
     * Lanza soundsgood::engine_error si el archivo no existe, no es audio o está vacío.
     */
    decoded_audio decode_file(const juce::File& file, double target_sample_rate);

    /**
     * Convierte un canal de `from_rate` a `to_rate` con un interpolador sinc,
     * compensando su latencia para que el audio no quede desplazado.
     */
    std::vector<float> resample_channel(const float* input, std::int64_t length, double from_rate, double to_rate);
}
