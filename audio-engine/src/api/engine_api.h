#pragma once

#include <cstdint>
#include "core/commands/command_history.h"
#include <memory>
#include <string>
#include <vector>

// Fachada pública del motor. El addon de N-API y las pruebas usan solo esta capa;
// no debe incluir tipos de N-API.
namespace juce
{
    template <typename> class AudioBuffer;
}

namespace soundsgood::audio
{
    class audio_engine;
    struct prepared_import;
}

namespace soundsgood::api
{
    struct engine_version
    {
        std::string engine; // versión del motor, p. ej. "0.1.0" (project() de CMake)
        std::string juce;   // versión de JUCE, p. ej. "JUCE v9.0.3"
    };

    engine_version get_version();

    struct source_state
    {
        std::string id;
        std::string file_name;
        std::int64_t length = 0;
        int channels = 0;
    };

    struct clip_state
    {
        std::string id;
        std::string source_id;
        std::int64_t timeline_start = 0;
        std::int64_t source_start = 0;
        std::int64_t length = 0;
    };

    struct track_state
    {
        std::string id;
        std::string name;
        bool muted = false;
        std::vector<clip_state> clips;
    };

    /** Lo que la interfaz necesita para dibujar un proyecto. Posiciones en samples. */
    struct project_state
    {
        std::string id;
        int sample_rate = 0;
        std::int64_t length = 0;
        std::vector<source_state> sources;
        std::vector<track_state> tracks;
        bool can_undo = false, can_redo = false;
    };

    struct transport_state
    {
        std::string project_id;
        bool playing = false;
        std::int64_t position = 0;
        std::int64_t length = 0;
        int sample_rate = 0;
    };

    struct output_state
    {
        std::string device_name;
        bool virtual_device = false;
    };

    struct input_state
    {
        std::string device_name;
        /** true si es la entrada simulada (un tono, para las pruebas). */
        bool simulated = false;
        double sample_rate = 0;
        int channels = 0;
    };

    /** Nivel y tiempo de la grabación en curso. Solo lee atómicos: sirve en cualquier hilo. */
    struct recording_state
    {
        bool recording = false;
        /** RMS del último bloque, 0 – 1. */
        float level = 0;
        /** Samples grabados (por canal) a `sample_rate`. */
        std::int64_t position = 0;
        double sample_rate = 0;
    };

    /** Una toma terminada, pendiente de usar o descartar. */
    struct take_state
    {
        std::string id;
        std::int64_t length = 0;
        double sample_rate = 0;
        int channels = 0;
    };

    /** Estado de la vista previa. Posiciones a la frecuencia del proyecto. */
    struct preview_state
    {
        bool playing = false;
        std::int64_t position = 0;
        std::int64_t length = 0;
        int sample_rate = 0;
    };

    /** Audio importado y decodificado fuera del hilo principal. */
    using import_handle = std::shared_ptr<audio::prepared_import>;

    /** Muestras decodificadas de una fuente (inmutables: se pueden leer desde cualquier hilo). */
    using source_buffer = std::shared_ptr<const juce::AudioBuffer<float>>;

    /**
     * El motor de audio. Todos los métodos se llaman desde el hilo principal,
     * salvo los estáticos (prepare_import, compute_peaks) y playback_snapshot(),
     * que se pueden llamar desde cualquier hilo.
     */
    class engine
    {
    public:
        engine();
        ~engine();
        engine(const engine&) = delete;
        engine& operator=(const engine&) = delete;

        output_state start_output(bool force_virtual);
        void stop_output();

        project_state open_project(const std::string& project_id, const std::string& folder);
        project_state project(const std::string& project_id) const;
        project_state execute(const std::string& id, core::edit operation);
        project_state undo(const std::string& id);
        project_state redo(const std::string& id);
        std::string project_folder(const std::string& project_id) const;

        /** Copia y decodifica el archivo. Tarda: va en un hilo de trabajo. */
        static import_handle prepare_import(const std::string& project_folder, const std::string& file_path);
        project_state add_import(const std::string& project_id, import_handle import);

        /** Las muestras de una fuente, para calcular sus picos en un hilo de trabajo. */
        source_buffer source(const std::string& project_id, const std::string& source_id) const;

        /** Picos [min, max, …] de una fuente, uno por cada `samples_per_peak` samples. */
        static std::vector<float> compute_peaks(const source_buffer& source, int samples_per_peak);

        void set_active_project(const std::string& project_id);
        transport_state play();
        transport_state pause();
        transport_state seek(double seconds);
        transport_state transport() const;
        /** Como transport(), pero sin project_id: solo lee atómicos, así que sirve en cualquier hilo. */
        transport_state playback_snapshot() const;

        // Grabación (los modales Grabar audio → Grabando → ¿Suena bien?)
        input_state start_recording(bool simulated);
        take_state stop_recording();
        /** Cualquier hilo. */
        recording_state recording_snapshot() const;
        /** Ruta del archivo de una toma pendiente (para escucharla). */
        std::string take_path(const std::string& take_id) const;
        void discard_take(const std::string& take_id);
        /** Saca la toma de las pendientes; regresa la ruta de su archivo. */
        std::string claim_take(const std::string& take_id);
        /** Decodifica la toma y la mueve a audio/ del proyecto. Tarda: va en un hilo de trabajo. */
        static import_handle prepare_take(const std::string& project_folder, const std::string& take_path);

        // Vista previa (¿Suena bien? y Elegir sonidos)
        /** Decodifica un archivo para la vista previa. Tarda: va en un hilo de trabajo. */
        static source_buffer decode_preview(const std::string& path);
        /** Cambia lo que suena en la vista previa (empieza en pausa, al inicio). */
        preview_state set_preview(source_buffer audio);
        preview_state preview_play();
        preview_state preview_pause();
        preview_state preview_seek(double seconds);
        /** Quita el audio de la vista previa. */
        preview_state preview_stop();
        /** Cualquier hilo. */
        preview_state preview_snapshot() const;

    private:
        std::unique_ptr<audio::audio_engine> impl_;
    };
}
