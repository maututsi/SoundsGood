#pragma once

#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>

#include "core/model/project.h"
#include "audio/dsp/clip_processor.h"

namespace soundsgood::audio
{
    /** Un clip listo para sonar: apunta directo a las muestras decodificadas. */
    struct graph_clip
    {
        std::shared_ptr<const juce::AudioBuffer<float>> buffer;
        std::int64_t timeline_start = 0;
        std::int64_t source_start = 0;
        std::int64_t length = 0;
        clip_processing processing;
        std::int64_t envelope_offset = 0, envelope_length = 0;
    };

    /** Resultado DSP reutilizable, solo se consulta al compilar otro grafo. */
    struct processed_audio
    {
        std::shared_ptr<const juce::AudioBuffer<float>> source, result;
        double speed, echo, reverb;
        std::int64_t start, length;
    };

    /** Grafo inmutable: el callback recorre solo clips, sin búsquedas en la caché. */
    struct playback_graph
    {
        std::int64_t length = 0;
        std::vector<graph_clip> clips;
        // Caché inmutable, no se consulta desde el callback. Solo resultados usados por este grafo.
        std::vector<processed_audio> processed;
    };

    using buffer_lookup = std::function<std::shared_ptr<const juce::AudioBuffer<float>>(const std::string& source_id)>;

    /** Arma el grafo de un proyecto. Las fuentes que `lookup` no encuentra se omiten. */
    std::shared_ptr<const playback_graph> compile_graph(const core::project& project, const buffer_lookup& lookup,
                                                        const playback_graph* previous = nullptr);
}
