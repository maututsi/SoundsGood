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
#include "playback/transport.h"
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

    /**
     * Dueño de los proyectos abiertos, sus fuentes decodificadas, el transporte
     * y la salida de audio. Todos los métodos se llaman desde el hilo principal,
     * salvo prepare_import (cualquier hilo).
     */
    class audio_engine
    {
    public:
        audio_engine();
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
        device_service output_;
    };
}
