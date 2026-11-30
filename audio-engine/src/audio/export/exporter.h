#pragma once

// Exportar la mezcla de un proyecto a un archivo (pantalla "Compartir tu audio").
//
// Todo es offline: se renderiza el grafo con render_block (lo mismo que suena)
// en un hilo de trabajo, nunca en el hilo de audio. El archivo se escribe
// primero como "<destino>.part" y solo se renombra al terminar, así que un
// fallo o una cancelación no dejan un archivo a medias.

#include <atomic>
#include <cstdint>
#include <functional>

#include <juce_core/juce_core.h>

#include "audio/engine_error.h"
#include "audio/playback/playback_graph.h"

namespace soundsgood::audio
{
    enum class export_format { wav, flac, ogg };

    /** Los tres niveles del mockup (Ligera, Recomendada, Máxima). */
    enum class export_quality { light, recommended, maximum };

    struct export_settings
    {
        export_format format = export_format::wav;
        export_quality quality = export_quality::recommended;
    };

    /**
     * Cómo se codifica cada nivel:
     * - WAV:  16 bits, 24 bits, 32 bits flotante.
     * - FLAC: 16 bits, 24 bits, 24 bits con compresión máxima (FLAC no admite más de 24 bits).
     * - OGG Vorbis: 128, 192 y 256 kbps (calidad nominal; el bitrate real varía con el audio).
     */
    struct export_encoding
    {
        int bits_per_sample = 16;
        bool floating_point = false;
        /** Índice en getQualityOptions() del formato (FLAC: compresión 0–8; OGG: bitrate). */
        int quality_index = 0;
    };

    export_encoding encoding_for(const export_settings& settings);

    /** Frecuencia y canales de todo lo que se exporta (la del proyecto, en estéreo). */
    inline constexpr int export_channels = 2;

    /** Se canceló la exportación (no es un error que haya que mostrar). */
    class export_cancelled : public engine_error
    {
    public:
        export_cancelled() : engine_error("Se canceló la exportación.") {}
    };

    /** Avance de 0 a 1. Se llama desde el hilo que exporta. */
    using export_progress = std::function<void(double fraction)>;

    /**
     * Renderiza toda la mezcla y la escribe en `destination` (lo reemplaza si ya
     * existe). Revisa `cancel` en cada bloque. Regresa el tamaño del archivo en bytes.
     * Lanza engine_error si el proyecto está vacío o no se puede escribir, y
     * export_cancelled si se canceló.
     */
    std::int64_t export_mix(const playback_graph& graph, const export_settings& settings,
                            const juce::File& destination, const export_progress& progress,
                            const std::atomic<bool>& cancel);

    /**
     * Tamaño aproximado del archivo, en bytes. WAV se calcula exacto; FLAC y OGG
     * codifican en memoria la mezcla completa si dura poco, o unos tramos
     * repartidos a lo largo del proyecto si es larga, y escalan el resultado.
     */
    std::int64_t estimate_export_size(const playback_graph& graph, const export_settings& settings);
}
