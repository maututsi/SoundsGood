#pragma once

#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>

#include "core/model/project.h"

namespace soundsgood::audio
{
    /** Un clip listo para sonar: apunta directo a las muestras decodificadas. */
    struct graph_clip
    {
        std::shared_ptr<const juce::AudioBuffer<float>> buffer;
        std::int64_t timeline_start = 0;
        std::int64_t source_start = 0;
        std::int64_t length = 0;
    };

    /**
     * Versión "compilada" e inmutable de un proyecto, la que lee el hilo de audio.
     * Solo incluye lo que suena (sin pistas silenciadas) y no tiene strings ni
     * búsquedas: se recorre de forma lineal en cada bloque.
     */
    struct playback_graph
    {
        std::int64_t length = 0;
        std::vector<graph_clip> clips;
    };

    using buffer_lookup = std::function<std::shared_ptr<const juce::AudioBuffer<float>>(const std::string& source_id)>;

    /** Arma el grafo de un proyecto. Las fuentes que `lookup` no encuentra se omiten. */
    std::shared_ptr<const playback_graph> compile_graph(const core::project& project, const buffer_lookup& lookup);
}
