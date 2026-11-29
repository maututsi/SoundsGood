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
    };

    struct clip
    {
        std::string id;
        std::string source_id;
        /** Dónde empieza en la línea de tiempo. */
        std::int64_t timeline_start = 0;
        /** Parte de la fuente que se usa: [source_start, source_end). */
        std::int64_t source_start = 0;
        std::int64_t source_end = 0;

        std::int64_t length() const { return source_end - source_start; }
        std::int64_t timeline_end() const { return timeline_start + length(); }
    };

    struct track
    {
        std::string id;
        std::string name;
        bool muted = false;
        std::vector<clip> clips;
    };

    class project
    {
    public:
        explicit project(std::string id);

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

    private:
        std::string next_id(const char* prefix);

        std::string id_;
        std::vector<source_info> sources_;
        std::vector<track> tracks_;
        std::uint64_t id_counter_ = 0;
    };
}
