#pragma once

// Señales y archivos de prueba. Se generan en cada corrida para no depender
// de archivos binarios en el repo.

#include <juce_audio_basics/juce_audio_basics.h>
#include <juce_core/juce_core.h>

namespace soundsgood::test
{
    juce::AudioBuffer<float> sine(int channels, int length, double frequency, double sample_rate, float amplitude = 0.5f);

    /** Buffer de ceros con un 1.0 en `position`. */
    juce::AudioBuffer<float> impulse(int channels, int length, int position);

    /** Rampa 0, 1/length, 2/length… (cada sample distinto, para comparar posiciones). */
    juce::AudioBuffer<float> ramp(int channels, int length);

    enum class file_format { wav, flac, ogg };

    void write_audio(const juce::File& file, const juce::AudioBuffer<float>& buffer, double sample_rate,
                     file_format format, int bits_per_sample = 24);

    /** Cruces por cero de negativo a positivo: aproxima la frecuencia de un seno. */
    int rising_zero_crossings(const float* samples, int length);

    float rms(const float* samples, int length);

    /** Carpeta temporal que se borra al salir del alcance. */
    class temp_dir
    {
    public:
        temp_dir();
        ~temp_dir();
        juce::File path;
    };
}
