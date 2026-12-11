#pragma once

#include <cstdint>
#include <map>
#include <memory>
#include <string>
#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>
#include <juce_core/juce_core.h>

#include "core/model/project.h"
#include "core/commands/command_history.h"
#include "devices/device_service.h"
#include "devices/input_service.h"
#include "playback/preview_player.h"
#include "playback/transport.h"
#include "recording/recorder.h"
#include "sources/audio_decoder.h"

namespace soundsgood::audio
{
    /** Audio importado y ya decodificado, listo para sumarse a un proyecto. */
    struct prepared_import
    {
        /** Nombre del archivo copiado dentro de audio/. */
        std::string file_name;
        /** Nombre para la pista (el nombre original del archivo). */
        std::string track_name;
        decoded_audio audio;
    };

    /** Proyecto leído de disco (project.json + audio decodificado), listo para abrirse. */
    struct prepared_project
    {
        /** null si la carpeta todavía no tiene project.json (proyecto nuevo). */
        std::unique_ptr<core::project> model;
        std::map<std::string, std::shared_ptr<const juce::AudioBuffer<float>>> buffers;
        /** Archivos de audio/ que no se encontraron o no se pudieron leer (sus clips quedan en silencio). */
        std::vector<std::string> missing_files;
        std::shared_ptr<const playback_graph> graph;
    };

    struct prepared_edit
    {
        core::project model;
        core::command_history history;
        std::map<std::string, std::shared_ptr<const juce::AudioBuffer<float>>> buffers;
        std::shared_ptr<const playback_graph> graph;
        std::uint64_t revision;
        std::shared_ptr<const int> identity;
    };

    /** Clip copiado (Ctrl+C), con lo necesario para pegarlo en cualquier proyecto. */
    struct copied_clip
    {
        std::string project_id;
        core::clip clip;
        core::source_info source;
        /** Archivo de la fuente al copiar (por si el proyecto de origen ya se cerró). */
        std::string file;
        std::shared_ptr<const juce::AudioBuffer<float>> buffer;
    };

    /** Un pegado en curso: se prepara en el hilo principal y se procesa en uno de trabajo. */
    struct prepared_paste
    {
        std::shared_ptr<const copied_clip> copied;
        /** Pista destino; vacía si el clip va en una pista nueva llamada `track_name`. */
        std::string track_id, track_name;
        std::int64_t timeline_start = 0;
        /** Fuente del proyecto que ya tiene ese audio; vacía si hay que copiarlo a audio/. */
        std::string source_id;
        /** Carpeta del proyecto destino y archivo que se copia a su audio/. */
        std::string folder, file;
        /** Lo que se copió a audio/ (se borra si el pegado falla). */
        juce::File copied_file;
        std::shared_ptr<prepared_edit> edit;
    };

    /** Una grabación terminada que todavía no se usa ni se descarta. */
    struct take
    {
        std::string id;
        juce::File file;
        /** Samples por canal, a `sample_rate` (la del micrófono). */
        std::int64_t length = 0;
        double sample_rate = 0;
        int channels = 0;
    };

    /**
     * Dueño de los proyectos abiertos, sus fuentes decodificadas, el transporte
     * y la salida de audio. Todos los métodos se llaman desde el hilo principal,
     * salvo prepare_import (cualquier hilo).
     */
    class audio_engine
    {
    public:
        /**
         * `takes_folder`: dónde se guardan las tomas mientras no se usan. Por
         * defecto, una carpeta nueva dentro de la carpeta temporal del sistema.
         * Se borra (con las tomas que quedaron sin usar) al destruir el motor.
         */
        explicit audio_engine(juce::File takes_folder = {});
        ~audio_engine();

        output_info start_output(bool force_virtual);
        void stop_output();

        /**
         * Abre (o regresa, si ya estaba abierto) el proyecto de esa carpeta. Si
         * tiene project.json, lo lee y decodifica su audio (tarda: la app usa
         * load_project en un hilo de trabajo y luego add_opened).
         */
        const core::project& open_project(const std::string& project_id, const std::string& folder);

        /** Lee project.json y decodifica el audio de la carpeta. Cualquier hilo. */
        static prepared_project load_project(const std::string& project_id, const std::string& folder);
        /** Registra el proyecto leído. Si ya estaba abierto, ignora `loaded` y regresa el abierto. */
        const core::project& add_opened(const std::string& project_id, const std::string& folder,
                                        prepared_project loaded);

        bool is_open(const std::string& project_id) const { return projects_.contains(project_id); }
        std::vector<std::string> open_projects() const;
        const core::project& project(const std::string& project_id) const;
        std::string project_folder(const std::string& project_id) const;
        /** Archivos de audio que faltaban al abrir el proyecto. */
        const std::vector<std::string>& missing_files(const std::string& project_id) const
        {
            return data(project_id).missing_files;
        }

        /** true si cambió desde que se abrió o se guardó por última vez. */
        bool dirty(const std::string& project_id) const;
        /**
         * Escribe <carpeta>/project.json (de forma atómica). Si se pasa `folder`,
         * el proyecto queda en esa carpeta (p. ej. después de renombrarlo).
         */
        void save_project(const std::string& project_id, const std::string& folder = {});
        /** Lo quita de la memoria (sin guardar). Si era el que sonaba, se detiene. */
        void close_project(const std::string& project_id);

        /** Grafo de la mezcla completa, para calcular sus picos en un hilo de trabajo. */
        std::shared_ptr<const playback_graph> mix_graph(const std::string& project_id) const;
        /** Picos de la mezcla (0 – 1), `count` barras de igual duración. Cualquier hilo. */
        static std::vector<float> compute_mix_peaks(const playback_graph& graph, int count);

        /**
         * Copia el archivo a <carpeta>/audio/ (sin pisar otro con el mismo nombre)
         * y lo decodifica. Tarda: se llama desde un hilo de trabajo.
         */
        static prepared_import prepare_import(const std::string& project_folder, const std::string& file_path);

        /** Suma el audio preparado como pista nueva. */
        const core::project& add_import(const std::string& project_id, prepared_import import);

        std::shared_ptr<const juce::AudioBuffer<float>> source_buffer(const std::string& project_id,
                                                                     const std::string& source_id) const;

        /**
         * El proyecto que suena. Cambiarlo pausa la reproducción; cada proyecto
         * recuerda dónde quedó su cursor.
         */
        void set_active_project(const std::string& project_id);
        const std::string& active_project() const { return active_; }

        std::shared_ptr<prepared_edit> begin_edit(const std::string& id, std::optional<core::edit> operation, bool redo = false);
        static void process_edit(prepared_edit& edit);
        const core::project& finish_edit(const prepared_edit& edit);
        const core::project& execute(const std::string& id, core::edit operation);
        const core::project& undo(const std::string& id);
        const core::project& redo(const std::string& id);
        const core::command_history& history(const std::string& id) const { return data(id).history; }

        // Copiar y pegar clips ---------------------------------------------

        /** Copia el clip (con su audio decodificado) para pegarlo en este u otro proyecto. */
        void copy_clip(const std::string& project_id, const std::string& clip_id);
        bool has_copied_clip() const { return copied_ != nullptr; }
        /**
         * Empieza a pegar el clip copiado en `track_id` (vacío: en una pista nueva
         * llamada `track_name`), en `timeline_start`. Decide si el proyecto ya tiene
         * su audio o hay que copiarlo a audio/.
         */
        std::shared_ptr<prepared_paste> begin_paste(const std::string& project_id, const std::string& track_id,
                                                    const std::string& track_name, std::int64_t timeline_start);
        /** Copia el audio (si hace falta), aplica el comando y compila la mezcla. Cualquier hilo. */
        static void process_paste(prepared_paste& paste);
        const core::project& finish_paste(prepared_paste& paste);
        transport& playback() { return transport_; }
        const transport& playback() const { return transport_; }

        // Grabación --------------------------------------------------------

        /** Abre el micrófono (o la entrada simulada) y empieza una toma nueva. */
        input_info start_recording(bool simulated);
        /** Termina la toma y la deja pendiente hasta usarla o descartarla. */
        take stop_recording();
        const recorder& recording() const { return recorder_; }
        const take& find_take(const std::string& take_id) const;
        /** Borra el archivo de la toma ("descartar y regrabar"). */
        void discard_take(const std::string& take_id);
        /** Saca la toma de las pendientes para usarla en un proyecto; regresa su archivo. */
        juce::File claim_take(const std::string& take_id);
        /**
         * Decodifica la toma y la mueve a <carpeta>/audio/ como "Grabación.wav"
         * (sin pisar otra). Tarda: se llama desde un hilo de trabajo.
         */
        static prepared_import prepare_take(const std::string& project_folder, const std::string& take_path);

        // Vista previa -----------------------------------------------------

        /** Decodifica un archivo a la frecuencia de salida. Cualquier hilo. */
        static std::shared_ptr<const juce::AudioBuffer<float>> decode_preview(const std::string& path);
        preview_player& preview() { return preview_; }
        const preview_player& preview() const { return preview_; }

    private:
        struct open_project_data
        {
            core::command_history history;
            std::shared_ptr<const int> identity = std::make_shared<const int>(0);
            std::shared_ptr<const playback_graph> graph;
            std::string folder;
            std::unique_ptr<core::project> model;
            std::map<std::string, std::shared_ptr<const juce::AudioBuffer<float>>> buffers;
            std::vector<std::string> missing_files;
            /** Sube con cada cambio; si es distinta de saved_revision, hay cambios sin guardar. */
            std::uint64_t revision = 0;
            std::uint64_t saved_revision = 0;
            /** Dónde quedó el cursor la última vez que este proyecto sonó. */
            std::int64_t last_position = 0;
        };

        open_project_data& data(const std::string& project_id);
        const open_project_data& data(const std::string& project_id) const;
        void republish(const std::string& project_id);
        static std::shared_ptr<const playback_graph> graph_of(const core::project& model, const open_project_data& entry);
        /** Aplica `change` a una copia del proyecto y su historial; si no falla, la publica. */
        template <typename Change>
        const core::project& edit(const std::string& id, Change&& change);

        std::map<std::string, open_project_data> projects_;
        std::string active_;

        std::shared_ptr<const copied_clip> copied_;
        /** Fuente que se creó al pegar el clip copiado en cada proyecto (para no copiar el audio otra vez). */
        std::map<std::string, std::string> pasted_sources_;
        transport transport_;
        preview_player preview_;
        output_mixer mixer_{transport_, preview_};

        juce::File takes_folder_;
        std::map<std::string, take> takes_;
        int next_take_ = 1;
        recorder recorder_;
        juce::File recording_file_;
        input_service input_;

        device_service output_;
    };
}
