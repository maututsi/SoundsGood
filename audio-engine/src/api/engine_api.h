#pragma once

#include <atomic>
#include <cstdint>
#include "core/commands/command_history.h"
#include <functional>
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
    struct prepared_edit;
    struct prepared_paste;
    struct prepared_project;
    struct playback_graph;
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
        double gain_db = 0;
        std::int64_t fade_in = 0, fade_out = 0;
        bool smooth_fades = false;
        double echo = 0, reverb = 0;
        double speed = 1;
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
        /** Hay cambios sin guardar en project.json. */
        bool dirty = false;
        /** Archivos de audio/ que no se encontraron al abrir (sus clips suenan en silencio). */
        std::vector<std::string> missing_files;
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
    using edit_handle = std::shared_ptr<audio::prepared_edit>;
    using import_handle = std::shared_ptr<audio::prepared_import>;
    using paste_handle = std::shared_ptr<audio::prepared_paste>;

    /** Muestras decodificadas de una fuente (inmutables: se pueden leer desde cualquier hilo). */
    using source_buffer = std::shared_ptr<const juce::AudioBuffer<float>>;

    /** Proyecto leído de disco fuera del hilo principal. */
    using open_handle = std::shared_ptr<audio::prepared_project>;

    /** Mezcla "compilada" e inmutable de un proyecto (se puede leer desde cualquier hilo). */
    using mix_handle = std::shared_ptr<const audio::playback_graph>;

    /** Formatos y niveles de "Compartir tu audio" (ver audio/export/exporter.h). */
    enum class export_format { wav, flac, ogg };
    enum class export_quality { light, recommended, maximum };

    struct export_estimate
    {
        std::int64_t light = 0, recommended = 0, maximum = 0;
    };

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

        /** Abre el proyecto (leyendo project.json si existe). En la app se usa prepare_open + finish_open. */
        project_state open_project(const std::string& project_id, const std::string& folder);
        /** Lee project.json y decodifica el audio. Tarda: va en un hilo de trabajo. */
        static open_handle prepare_open(const std::string& project_id, const std::string& folder);
        project_state finish_open(const std::string& project_id, const std::string& folder, open_handle loaded);
        bool is_open(const std::string& project_id) const;
        std::vector<std::string> open_projects() const;
        /** Guarda project.json; con `folder`, el proyecto pasa a esa carpeta. */
        project_state save_project(const std::string& project_id, const std::string& folder = {});
        /** Lo quita de la memoria sin guardar. */
        void close_project(const std::string& project_id);
        mix_handle mix(const std::string& project_id) const;
        /** Picos de la mezcla (0 – 1) para la miniatura. Tarda: va en un hilo de trabajo. */
        static std::vector<float> compute_mix_peaks(const mix_handle& mix, int count);
        /**
         * Exporta la mezcla a `path` (UTF-8). Tarda: va en un hilo de trabajo.
         * `progress` recibe el avance (0 – 1) desde ese hilo; `cancel` se revisa en
         * cada bloque. Regresa el tamaño del archivo en bytes.
         */
        static std::int64_t export_mix(const mix_handle& mix, export_format format, export_quality quality,
                                       const std::string& path, const std::function<void(double)>& progress,
                                       const std::atomic<bool>& cancel);
        /** Tamaño aproximado de los tres niveles de un formato. Tarda: va en un hilo de trabajo. */
        static export_estimate estimate_export(const mix_handle& mix, export_format format);
        project_state project(const std::string& project_id) const;
        edit_handle begin_edit(const std::string& id, std::optional<core::edit> operation, bool redo = false);
        static void process_edit(const edit_handle& job);
        project_state finish_edit(const edit_handle& job);
        project_state execute(const std::string& id, core::edit operation);
        project_state undo(const std::string& id);
        project_state redo(const std::string& id);
        std::string project_folder(const std::string& project_id) const;

        /** Copia el clip (con su audio) para pegarlo en este u otro proyecto abierto. */
        void copy_clip(const std::string& project_id, const std::string& clip_id);
        bool has_copied_clip() const;
        /**
         * Pega el clip copiado en `track_id` (vacío: en una pista nueva llamada
         * `track_name`) en `timeline_start`. Si el audio es de otro proyecto, se
         * copia a su audio/ en process_paste, que va en un hilo de trabajo.
         */
        paste_handle begin_paste(const std::string& project_id, const std::string& track_id,
                                 const std::string& track_name, std::int64_t timeline_start);
        static void process_paste(const paste_handle& paste);
        project_state finish_paste(const paste_handle& paste);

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
