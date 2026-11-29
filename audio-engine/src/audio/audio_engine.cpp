#include "audio_engine.h"

#include "engine_error.h"
#include "playback/playback_graph.h"

namespace soundsgood::audio
{
    namespace
    {
        /** "voz.wav", "voz (2).wav", "voz (3).wav"… (mismo estilo que las carpetas de proyecto). */
        juce::File free_file(const juce::File& folder, const juce::String& name, const juce::String& extension)
        {
            juce::File candidate = folder.getChildFile(name + extension);
            for (int n = 2; candidate.exists(); ++n)
                candidate = folder.getChildFile(name + " (" + juce::String(n) + ")" + extension);
            return candidate;
        }
    }

    audio_engine::audio_engine() : output_(core::project_sample_rate) {}

    audio_engine::~audio_engine()
    {
        // La salida usa el transporte: se detiene antes de que se destruya.
        output_.stop();
    }

    output_info audio_engine::start_output(bool force_virtual)
    {
        return output_.start(transport_, force_virtual);
    }

    void audio_engine::stop_output()
    {
        output_.stop();
    }

    const core::project& audio_engine::open_project(const std::string& project_id, const std::string& folder)
    {
        auto it = projects_.find(project_id);
        if (it == projects_.end())
        {
            open_project_data entry;
            entry.folder = folder;
            entry.model = std::make_unique<core::project>(project_id);
            it = projects_.emplace(project_id, std::move(entry)).first;
        }
        return *it->second.model;
    }

    audio_engine::open_project_data& audio_engine::data(const std::string& project_id)
    {
        auto it = projects_.find(project_id);
        if (it == projects_.end())
            throw engine_error("El proyecto no está abierto en el motor de audio.");
        return it->second;
    }

    const audio_engine::open_project_data& audio_engine::data(const std::string& project_id) const
    {
        auto it = projects_.find(project_id);
        if (it == projects_.end())
            throw engine_error("El proyecto no está abierto en el motor de audio.");
        return it->second;
    }

    const core::project& audio_engine::project(const std::string& project_id) const
    {
        return *data(project_id).model;
    }

    std::string audio_engine::project_folder(const std::string& project_id) const
    {
        return data(project_id).folder;
    }

    prepared_import audio_engine::prepare_import(const std::string& project_folder, const std::string& file_path)
    {
        const juce::File source(juce::String::fromUTF8(file_path.c_str()));
        if (!source.existsAsFile())
            throw engine_error("No se encontró el archivo " + source.getFileName().toStdString() + ".");

        // Primero se decodifica: si no es audio, no se copia nada al proyecto.
        decoded_audio audio = decode_file(source, core::project_sample_rate);

        const juce::File audio_folder = juce::File(juce::String::fromUTF8(project_folder.c_str())).getChildFile("audio");
        if (!audio_folder.createDirectory())
            throw engine_error("No se pudo crear la carpeta audio del proyecto.");

        const juce::File copy = free_file(audio_folder, source.getFileNameWithoutExtension(), source.getFileExtension());
        if (!source.copyFileTo(copy))
            throw engine_error("No se pudo copiar " + source.getFileName().toStdString() + " al proyecto.");

        return {copy.getFileName().toStdString(), source.getFileName().toStdString(), std::move(audio)};
    }

    const core::project& audio_engine::add_import(const std::string& project_id, prepared_import import)
    {
        auto& entry = data(project_id);
        const auto& source = entry.model->add_source(import.file_name, import.audio.length, import.audio.channels);
        entry.buffers[source.id] = std::move(import.audio.buffer);
        entry.model->add_track_with_source(source.id, import.track_name);
        entry.history.clear();
        republish(project_id);
        return *entry.model;
    }

    std::shared_ptr<const juce::AudioBuffer<float>> audio_engine::source_buffer(const std::string& project_id,
                                                                               const std::string& source_id) const
    {
        const auto& entry = data(project_id);
        auto it = entry.buffers.find(source_id);
        if (it == entry.buffers.end())
            throw engine_error("No se encontró el audio " + source_id + " en el proyecto.");
        return it->second;
    }

    void audio_engine::set_active_project(const std::string& project_id)
    {
        data(project_id); // valida que esté abierto
        if (active_ == project_id)
            return;
        transport_.pause();
        active_ = project_id;
        transport_.seek(0);
        republish(project_id);
    }

    const core::project& audio_engine::execute(const std::string& id, core::edit operation)
    {
        auto& entry = data(id);
        auto model = *entry.model;
        auto history = entry.history;
        history.execute(model, std::move(operation));
        auto graph = compile_graph(model, [&entry](const std::string& source_id) {
            return entry.buffers.at(source_id);
        });
        if (id == active_) transport_.set_graph(std::move(graph));
        *entry.model = std::move(model);
        entry.history = std::move(history);
        return *entry.model;
    }

    const core::project& audio_engine::undo(const std::string& id)
    {
        auto& entry = data(id);
        auto model = *entry.model;
        auto history = entry.history;
        history.undo(model);
        auto graph = compile_graph(model, [&entry](const std::string& source_id) {
            return entry.buffers.at(source_id);
        });
        if (id == active_) transport_.set_graph(std::move(graph));
        *entry.model = std::move(model);
        entry.history = std::move(history);
        return *entry.model;
    }

    const core::project& audio_engine::redo(const std::string& id)
    {
        auto& entry = data(id);
        auto model = *entry.model;
        auto history = entry.history;
        history.redo(model);
        auto graph = compile_graph(model, [&entry](const std::string& source_id) {
            return entry.buffers.at(source_id);
        });
        if (id == active_) transport_.set_graph(std::move(graph));
        *entry.model = std::move(model);
        entry.history = std::move(history);
        return *entry.model;
    }

    void audio_engine::republish(const std::string& project_id)
    {
        if (project_id != active_)
            return;
        const auto& entry = data(project_id);
        transport_.set_graph(compile_graph(*entry.model, [&entry](const std::string& source_id) {
            auto it = entry.buffers.find(source_id);
            return it == entry.buffers.end() ? nullptr : it->second;
        }));
    }
}
