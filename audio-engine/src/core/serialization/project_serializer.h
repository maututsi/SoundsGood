#pragma once

#include <stdexcept>
#include <string>

#include "core/model/project.h"

// project ↔ project.json. Lo escribe y lo lee solo el motor.
//
// {
//   "format": "soundsgood-project",
//   "version": 2,
//   "sampleRate": 48000,
//   "nextId": 7,
//   "sources": [{ "id": "src-1", "file": "voz.wav", "length": 96000, "channels": 2 }],
//   "tracks": [{
//     "id": "trk-2", "name": "voz.wav", "muted": false,
//     "clips": [{ "id": "clp-3", "source": "src-1",
//                 "timelineStart": 0, "sourceStart": 0, "sourceEnd": 96000,
//                 "speed": 1, "speedStart": -1, "speedEnd": -1, "gainDb": 0,
//                 "fadeIn": 0, "fadeOut": 0, "smoothFades": false,
//                 "envelopeOffset": 0, "envelopeLength": 0,
//                 "echo": 0, "reverb": 0, "effectOffset": 0, "effectLength": 0 }]
//   }]
// }
//
// Las posiciones van en samples; speedStart/speedEnd admiten fracciones. El id del proyecto no se guarda: es
// el de meta.json, que maneja el editor.
namespace soundsgood::core
{
    inline constexpr int project_format_version = 2;
    inline constexpr const char* project_file_name = "project.json";

    /** El archivo no se pudo leer como proyecto. El mensaje se puede mostrar en la app. */
    class serialization_error : public std::runtime_error
    {
    public:
        explicit serialization_error(const std::string& message) : std::runtime_error(message) {}
    };

    std::string to_json(const project& value);

    /** Lanza serialization_error con un mensaje claro si el texto no es un proyecto válido. */
    project from_json(const std::string& project_id, const std::string& text);
}
