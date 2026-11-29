#pragma once

#include <cstdint>
#include <map>
#include <memory>
#include <string>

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

        /** Abre (o regresa, si ya estaba abierto) el proyecto de esa carpeta. */
        const core::project& open_project(const std::string& project_id, const std::string& folder);
        const core::project& project(const std::string& project_id) const;
        std::string project_folder(const std::string& project_id) const;

        /**
         * Copia el archivo a <carpeta>/audio/ (sin pisar otro con el mismo nombre)
         * y lo decodifica. Tarda: se llama desde un hilo de trabajo.
         */
        static prepared_import prepare_import(const std::string& project_folder, const std::string& file_path);

        /** Suma el audio preparado como pista nueva. */
        const core::project& add_import(const std::string& project_id, prepared_import import);

        std::shared_ptr<const juce::AudioBuffer<float>> source_buffer(const std::string& project_id,
                                                                     const std::string& source_id) const;

        /** El proyecto que suena. Cambiarlo pausa la reproducción. */
        void set_active_project(const std::string& project_id);
        const std::string& active_project() const { return active_; }

        const core::project& execute(const std::string& id, core::edit operation);
        const core::project& undo(const std::string& id);
        const core::project& redo(const std::string& id);
        const core::command_history& history(const std::string& id) const { return data(id).history; }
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
            std::string folder;
            std::unique_ptr<core::project> model;
            std::map<std::string, std::shared_ptr<const juce::AudioBuffer<float>>> buffers;
        };

        open_project_data& data(const std::string& project_id);
        const open_project_data& data(const std::string& project_id) const;
        void republish(const std::string& project_id);

        std::map<std::string, open_project_data> projects_;
        std::string active_;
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
