#pragma once

#include <cstdint>
#include <string>
#include <vector>

// Modelo de un proyecto: fuentes de audio, pistas y clips. Las posiciones se
// guardan en samples (a la frecuencia del proyecto) para que cortar y mover
// sean exactos. No depende de nada de audio: es solo datos.
namespace soundsgood::core
{
    /** Frecuencia de trabajo de todos los proyectos. */
    inline constexpr int project_sample_rate = 48000;

    struct source_info
    {
        std::string id;
        /** Nombre del archivo dentro de la carpeta audio/ del proyecto. */
        std::string file_name;
        /** Duración en samples, ya convertida a la frecuencia del proyecto. */
        std::int64_t length = 0;
        int channels = 0;
        bool operator==(const source_info&) const = default;
    };

    struct clip
    {
        std::string id;
        std::string source_id;
        /** Dónde empieza en la línea de tiempo. */
        std::int64_t timeline_start = 0;
        /** Parte de la fuente procesada a speed: [source_start, source_end). */
        std::int64_t source_start = 0;
        std::int64_t source_end = 0;
        double speed = 1;
        // Límites originales: evitan acumular redondeos al cambiar velocidad.
        double speed_start = -1, speed_end = -1;
        double gain_db = 0;
        double echo = 0, reverb = 0;
        std::int64_t effect_offset = 0, effect_length = 0;
        std::int64_t fade_in = 0, fade_out = 0;
        bool smooth_fades = false;
        // El corte conserva la envolvente del clip original.
        std::int64_t envelope_offset = 0, envelope_length = 0;
        bool operator==(const clip&) const = default;

        std::int64_t length() const { return source_end - source_start; }
        std::int64_t timeline_end() const { return timeline_start + length(); }
    };

    struct track
    {
        std::string id;
        std::string name;
        bool muted = false;
        std::vector<clip> clips;
        bool operator==(const track&) const = default;
    };

    class project
    {
    public:
        explicit project(std::string id);

        /**
         * Reconstruye un proyecto guardado. Valida todo (ids únicos, clips dentro
         * de su fuente, pistas y fuentes existentes) y lanza std::invalid_argument
         * si algo no cuadra. `next_id` es el contador de ids; si es menor que el
         * mayor id guardado, se sube para que los ids nuevos no se repitan.
         */
        static project restore(std::string id, std::vector<source_info> sources, std::vector<track> tracks,
                               std::uint64_t next_id);

        /** Contador de ids (para guardarlo junto con el proyecto). */
        std::uint64_t id_counter() const { return id_counter_; }

        const std::string& id() const { return id_; }
        const std::vector<source_info>& sources() const { return sources_; }
        const std::vector<track>& tracks() const { return tracks_; }

        /** Fin del último clip, en samples. */
        std::int64_t length() const;

        const source_info* find_source(const std::string& source_id) const;

        /** Registra una fuente y le asigna un id nuevo. */
        const source_info& add_source(std::string file_name, std::int64_t length, int channels);

        /** Agrega una pista nueva con un clip que ocupa toda la fuente, desde el inicio. */
        const track& add_track_with_source(const std::string& source_id, std::string track_name);

        const track& add_track(std::string name);
        void remove_track(const std::string& track_id);
        void set_track_mute(const std::string& track_id, bool muted);
        const clip& add_clip(const std::string& track_id, const std::string& source_id,
                             std::int64_t timeline_start, std::int64_t source_start,
                             std::int64_t source_end);
        void remove_clip(const std::string& clip_id);
        /**
         * Pega una copia de `value` (un clip de este proyecto o de otro) en la
         * pista, en `timeline_start`, con un id nuevo y sus mismos ajustes
         * (volumen, desvanecidos, efectos, velocidad). Con `source`, primero
         * registra esa fuente (el audio ya copiado a audio/) y el clip la usa.
         */
        const clip& paste_clip(const std::string& track_id, std::int64_t timeline_start, clip value,
                               const source_info* source = nullptr);
        void move_clip(const std::string& clip_id, const std::string& track_id,
                       std::int64_t timeline_start);
        /** Corte en samples absolutos de la línea de tiempo, dentro del clip. */
        void set_clip_speed(const std::string& id, double speed);
        void set_clip_effects(const std::string& id, double echo, double reverb);
        void set_clip_gain(const std::string& id, double db);
        void set_clip_fades(const std::string& id, std::int64_t in, std::int64_t out, bool smooth);
        void split_clip(const std::string& clip_id, std::int64_t at);
        bool operator==(const project&) const = default;

        /**
         * Dónde cabe un clip de `length` samples en la pista, lo más cerca posible
         * de `desired`, sin encimarse con otro clip (se ignora `ignore_clip_id`,
         * el que se está moviendo). Si `desired` está libre, regresa `desired`.
         */
        std::int64_t free_start(const std::string& track_id, std::int64_t desired, std::int64_t length,
                                const std::string& ignore_clip_id = "") const;

    private:
        track& require_track(const std::string& track_id);
        track& clip_track(const std::string& clip_id);
        void validate_clip(const clip& value) const;
        /** Error si el clip se encima con otro de la pista (sin contar el mismo id). */
        void require_no_overlap(const track& t, const clip& value) const;
        std::string next_id(const char* prefix);

        std::string id_;
        std::vector<source_info> sources_;
        std::vector<track> tracks_;
        std::uint64_t id_counter_ = 0;
    };
}
