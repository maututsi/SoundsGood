#include "audio_engine.h"

#include <algorithm>

#include "core/serialization/project_serializer.h"
#include "engine_error.h"
#include "playback/playback_graph.h"
#include "playback/timeline_renderer.h"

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

    audio_engine::audio_engine(juce::File takes_folder)
        : takes_folder_(takes_folder != juce::File{}
                            ? takes_folder
                            : juce::File::getSpecialLocation(juce::File::tempDirectory)
                                  .getChildFile("SoundsGood")
                                  .getChildFile("tomas-" + juce::Uuid().toString())),
          output_(core::project_sample_rate)
    {
    }

    audio_engine::~audio_engine()
    {
        // La salida usa el transporte y la vista previa: se detiene antes de que se destruyan.
        output_.stop();
        input_.stop();
        recorder_.stop();
        // Las tomas que no se usaron no se quedan en la carpeta temporal.
        takes_folder_.deleteRecursively();
    }

    output_info audio_engine::start_output(bool force_virtual)
    {
        return output_.start(mixer_, force_virtual);
    }

    void audio_engine::stop_output()
    {
        output_.stop();
    }

    const core::project& audio_engine::open_project(const std::string& project_id, const std::string& folder)
    {
        if (is_open(project_id))
            return *data(project_id).model;
        return add_opened(project_id, folder, load_project(project_id, folder));
    }

    prepared_project audio_engine::load_project(const std::string& project_id, const std::string& folder)
    {
        prepared_project result;
        const juce::File dir(juce::String::fromUTF8(folder.c_str()));
        const juce::File file = dir.getChildFile(core::project_file_name);
        if (!file.existsAsFile())
            return result; // proyecto nuevo: todavía no se ha guardado

        juce::MemoryBlock bytes;
        if (!file.loadFileAsData(bytes))
            throw engine_error("No se pudo leer project.json.");
        try
        {
            result.model = std::make_unique<core::project>(core::from_json(project_id, bytes.toString().toStdString()));
        }
        catch (const core::serialization_error& error)
        {
            throw engine_error(error.what());
        }

        const juce::File audio_folder = dir.getChildFile("audio");
        for (const auto& source : result.model->sources())
        {
            const juce::File audio_file = audio_folder.getChildFile(juce::String::fromUTF8(source.file_name.c_str()));
            try
            {
                if (!audio_file.existsAsFile())
                    throw engine_error("falta");
                decoded_audio decoded = decode_file(audio_file, core::project_sample_rate);
                if (decoded.length < source.length)
                {
                    // El archivo cambió y quedó más corto: se completa con silencio
                    // para que ningún clip lea fuera del buffer.
                    auto padded = std::make_shared<juce::AudioBuffer<float>>(decoded.buffer->getNumChannels(),
                                                                             static_cast<int>(source.length));
                    padded->clear();
                    for (int c = 0; c < padded->getNumChannels(); ++c)
                        padded->copyFrom(c, 0, *decoded.buffer, c, 0, static_cast<int>(decoded.length));
                    decoded.buffer = std::move(padded);
                }
                result.buffers[source.id] = std::move(decoded.buffer);
            }
            catch (const std::exception&)
            {
                result.missing_files.push_back(source.file_name);
            }
        }
        result.graph = compile_graph(*result.model, [&](const std::string& id) {
            const auto it = result.buffers.find(id);
            return it == result.buffers.end() ? nullptr : it->second;
        });
        return result;
    }

    const core::project& audio_engine::add_opened(const std::string& project_id, const std::string& folder,
                                                  prepared_project loaded)
    {
        if (is_open(project_id))
            return *data(project_id).model;

        open_project_data entry;
        entry.folder = folder;
        entry.model = loaded.model ? std::move(loaded.model) : std::make_unique<core::project>(project_id);
        entry.buffers = std::move(loaded.buffers);
        entry.graph = std::move(loaded.graph);
        entry.missing_files = std::move(loaded.missing_files);
        return *projects_.emplace(project_id, std::move(entry)).first->second.model;
    }

    std::vector<std::string> audio_engine::open_projects() const
    {
        std::vector<std::string> ids;
        for (const auto& [id, entry] : projects_)
            ids.push_back(id);
        return ids;
    }

    bool audio_engine::dirty(const std::string& project_id) const
    {
        const auto& entry = data(project_id);
        return entry.revision != entry.saved_revision;
    }

    void audio_engine::save_project(const std::string& project_id, const std::string& folder)
    {
        auto& entry = data(project_id);
        if (!folder.empty())
            entry.folder = folder;

        const juce::File dir(juce::String::fromUTF8(entry.folder.c_str()));
        if (!dir.createDirectory())
            throw engine_error("No se pudo crear la carpeta del proyecto.");

        // Se escribe a un archivo temporal y luego se reemplaza: si algo falla a
        // la mitad, el project.json anterior queda intacto.
        const juce::File target = dir.getChildFile(core::project_file_name);
        juce::TemporaryFile temp(target);
        const auto json = core::to_json(*entry.model);
        if (!temp.getFile().replaceWithData(json.data(), json.size()) || !temp.overwriteTargetFileWithTemporary())
            throw engine_error("No se pudo guardar el proyecto en " + target.getFullPathName().toStdString() + ".");
        entry.saved_revision = entry.revision;
    }

    void audio_engine::close_project(const std::string& project_id)
    {
        data(project_id); // valida que esté abierto
        if (active_ == project_id)
        {
            transport_.pause();
            transport_.set_graph(nullptr);
            active_.clear();
        }
        projects_.erase(project_id);
    }

    std::shared_ptr<const playback_graph> audio_engine::graph_of(const core::project& model, const open_project_data& entry)
    {
        // Las fuentes cuyo audio falta se omiten: sus clips quedan en silencio.
        return compile_graph(model, [&entry](const std::string& source_id) {
            auto it = entry.buffers.find(source_id);
            return it == entry.buffers.end() ? nullptr : it->second;
        }, entry.graph.get());
    }

    std::shared_ptr<const playback_graph> audio_engine::mix_graph(const std::string& project_id) const
    {
        const auto& entry = data(project_id);
        return entry.graph ? entry.graph : graph_of(*entry.model, entry);
    }

    std::vector<float> audio_engine::compute_mix_peaks(const playback_graph& graph, int count)
    {
        std::vector<float> peaks(static_cast<size_t>(std::max(0, count)), 0.0f);
        if (count <= 0 || graph.length <= 0)
            return peaks;

        constexpr int block = 8192;
        juce::AudioBuffer<float> buffer(2, block);
        for (std::int64_t position = 0; position < graph.length; position += block)
        {
            const int n = static_cast<int>(std::min<std::int64_t>(block, graph.length - position));
            render_block(graph, position, buffer, 0, n);
            for (int i = 0; i < n; ++i)
            {
                const float value = std::max(std::abs(buffer.getSample(0, i)), std::abs(buffer.getSample(1, i)));
                const auto bin = static_cast<size_t>((position + i) * count / graph.length);
                peaks[bin] = std::max(peaks[bin], std::min(1.0f, value));
            }
        }
        return peaks;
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
        const auto& track = entry.model->add_track_with_source(source.id, import.track_name);
        auto graph = entry.graph ? std::make_shared<playback_graph>(*entry.graph) : std::make_shared<playback_graph>();
        const auto& clip = track.clips.front();
        graph->clips.push_back({entry.buffers.at(source.id), clip.timeline_start, 0, clip.length(),
            prepare_clip_processing(0, 0, 0, clip.length(), fade_curve::linear), 0, clip.length()});
        graph->length = entry.model->length();
        entry.history.clear();
        ++entry.revision;
        entry.graph = std::move(graph);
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
        auto& entry = data(project_id); // valida que esté abierto
        if (active_ == project_id)
            return;
        transport_.pause();
        if (is_open(active_))
            data(active_).last_position = transport_.snapshot().position;
        active_ = project_id;
        republish(project_id);
        // Después de publicar el grafo, para que el cursor se limite a su duración.
        transport_.seek(entry.last_position);
    }

    template <typename Change>
    const core::project& audio_engine::edit(const std::string& id, Change&& change)
    {
        auto& entry = data(id);
        auto model = *entry.model;
        auto history = entry.history;
        change(model, history);
        auto graph = graph_of(model, entry);
        entry.graph = graph;
        if (id == active_) transport_.set_graph(std::move(graph));
        *entry.model = std::move(model);
        entry.history = std::move(history);
        ++entry.revision;
        return *entry.model;
    }

    std::shared_ptr<prepared_edit> audio_engine::begin_edit(const std::string& id, std::optional<core::edit> operation, bool redo)
    {
        const auto& entry = data(id);
        auto job = std::make_shared<prepared_edit>(prepared_edit{*entry.model, entry.history, entry.buffers, entry.graph, entry.revision, entry.identity});
        if (operation) job->history.execute(job->model, std::move(*operation));
        else if (redo) job->history.redo(job->model);
        else job->history.undo(job->model);
        return job;
    }

    void audio_engine::process_edit(prepared_edit& job)
    {
        job.graph = compile_graph(job.model, [&](const std::string& id) {
            const auto it = job.buffers.find(id);
            return it == job.buffers.end() ? nullptr : it->second;
        }, job.graph.get());
    }

    const core::project& audio_engine::finish_edit(const prepared_edit& job)
    {
        auto& entry = data(job.model.id());
        if (entry.identity != job.identity || entry.revision != job.revision)
            throw engine_error("El proyecto cambió durante el procesamiento. Vuelve a aplicar la herramienta.");
        if (!job.graph) throw engine_error("El procesamiento no ha terminado.");
        auto model = std::make_unique<core::project>(job.model);
        auto history = job.history;
        if (job.model.id() == active_) transport_.set_graph(job.graph);
        entry.model = std::move(model);
        entry.history = std::move(history);
        entry.graph = job.graph;
        ++entry.revision;
        return *entry.model;
    }

    const core::project& audio_engine::execute(const std::string& id, core::edit operation)
    {
        return edit(id, [&](core::project& model, core::command_history& history) {
            history.execute(model, std::move(operation));
        });
    }

    const core::project& audio_engine::undo(const std::string& id)
    {
        return edit(id, [](core::project& model, core::command_history& history) { history.undo(model); });
    }

    const core::project& audio_engine::redo(const std::string& id)
    {
        return edit(id, [](core::project& model, core::command_history& history) { history.redo(model); });
    }

    void audio_engine::copy_clip(const std::string& project_id, const std::string& clip_id)
    {
        const auto& entry = data(project_id);
        for (const auto& track : entry.model->tracks())
            for (const auto& clip : track.clips)
            {
                if (clip.id != clip_id)
                    continue;
                const auto* source = entry.model->find_source(clip.source_id);
                const auto buffer = entry.buffers.find(clip.source_id);
                if (source == nullptr || buffer == entry.buffers.end())
                    throw engine_error("No se encontró el audio de este clip, así que no se puede copiar.");
                const auto file = juce::File(juce::String::fromUTF8(entry.folder.c_str()))
                                      .getChildFile("audio")
                                      .getChildFile(juce::String::fromUTF8(source->file_name.c_str()));
                copied_ = std::make_shared<const copied_clip>(
                    copied_clip{project_id, clip, *source, file.getFullPathName().toStdString(), buffer->second});
                pasted_sources_.clear();
                return;
            }
        throw engine_error("No se encontró el clip " + clip_id + ".");
    }

    std::shared_ptr<prepared_paste> audio_engine::begin_paste(const std::string& project_id,
                                                              const std::string& track_id,
                                                              const std::string& track_name,
                                                              std::int64_t timeline_start)
    {
        if (!copied_)
            throw engine_error("No hay ningún clip copiado.");
        const auto& entry = data(project_id);
        auto paste = std::make_shared<prepared_paste>();
        paste->copied = copied_;
        paste->track_id = track_id;
        paste->track_name = track_name;
        paste->timeline_start = timeline_start;
        paste->edit = std::make_shared<prepared_edit>(prepared_edit{
            *entry.model, entry.history, entry.buffers, entry.graph, entry.revision, entry.identity});

        // ¿El proyecto ya tiene este audio? (el mismo proyecto, o uno donde ya se pegó)
        const auto* own = entry.model->find_source(copied_->clip.source_id);
        const auto pasted = pasted_sources_.find(project_id);
        const auto same_buffer = [&](const std::string& id) {
            const auto it = entry.buffers.find(id);
            return entry.model->find_source(id) != nullptr && it != entry.buffers.end() && it->second == copied_->buffer;
        };
        if (project_id == copied_->project_id && own != nullptr && own->file_name == copied_->source.file_name
            && own->length == copied_->source.length)
            paste->source_id = own->id;
        else if (pasted != pasted_sources_.end() && same_buffer(pasted->second))
            paste->source_id = pasted->second;
        else
        {
            paste->folder = entry.folder;
            // Si el proyecto de origen sigue abierto se usa su carpeta actual (pudo cambiar de nombre).
            paste->file = is_open(copied_->project_id)
                ? juce::File(juce::String::fromUTF8(data(copied_->project_id).folder.c_str()))
                      .getChildFile("audio")
                      .getChildFile(juce::String::fromUTF8(copied_->source.file_name.c_str()))
                      .getFullPathName()
                      .toStdString()
                : copied_->file;
        }
        return paste;
    }

    void audio_engine::process_paste(prepared_paste& paste)
    {
        auto value = paste.copied->clip;
        std::optional<core::source_info> source;
        if (paste.source_id.empty())
        {
            const juce::File from(juce::String::fromUTF8(paste.file.c_str()));
            if (!from.existsAsFile())
                throw engine_error("No se encontró el audio del clip copiado. Vuelve a copiarlo.");
            const juce::File audio_folder =
                juce::File(juce::String::fromUTF8(paste.folder.c_str())).getChildFile("audio");
            if (!audio_folder.createDirectory())
                throw engine_error("No se pudo crear la carpeta audio del proyecto.");
            const juce::File copy = free_file(audio_folder, from.getFileNameWithoutExtension(), from.getFileExtension());
            if (!from.copyFileTo(copy))
                throw engine_error("No se pudo copiar " + from.getFileName().toStdString() + " al proyecto.");
            paste.copied_file = copy;
            source = core::source_info{"", copy.getFileName().toStdString(), paste.copied->source.length,
                                       paste.copied->source.channels};
        }
        else
            value.source_id = paste.source_id;

        try
        {
            auto& job = *paste.edit;
            job.history.execute(job.model, core::paste_clip{paste.track_id, paste.track_name, paste.timeline_start,
                                                            std::move(value), std::move(source)});
            if (paste.source_id.empty())
            {
                // La fuente nueva es la última: su audio es el que ya está decodificado en el portapapeles.
                paste.source_id = job.model.sources().back().id;
                job.buffers[paste.source_id] = paste.copied->buffer;
            }
            process_edit(job);
        }
        catch (...)
        {
            if (paste.copied_file != juce::File{})
                paste.copied_file.deleteFile();
            throw;
        }
    }

    const core::project& audio_engine::finish_paste(prepared_paste& paste)
    {
        const auto project_id = paste.edit->model.id();
        try
        {
            finish_edit(*paste.edit);
        }
        catch (...)
        {
            if (paste.copied_file != juce::File{})
                paste.copied_file.deleteFile();
            throw;
        }
        auto& entry = data(project_id);
        entry.buffers[paste.source_id] = paste.copied->buffer;
        if (paste.copied == copied_ && project_id != copied_->project_id)
            pasted_sources_[project_id] = paste.source_id;
        return *entry.model;
    }

    void audio_engine::republish(const std::string& project_id)
    {
        if (project_id != active_)
            return;
        const auto& entry = data(project_id);
        transport_.set_graph(entry.graph ? entry.graph : graph_of(*entry.model, entry));
    }
}

namespace soundsgood::audio
{
    input_info audio_engine::start_recording(bool simulated)
    {
        if (recorder_.recording())
            throw engine_error("Ya se está grabando.");

        recording_file_ = takes_folder_.getChildFile("toma-" + juce::String(next_take_) + ".wav");
        // El recorder necesita la frecuencia y los canales del micrófono, así que
        // primero se abre la entrada; sus bloques se ignoran hasta que el recorder empieza.
        const input_info info = input_.start(recorder_, simulated);
        try
        {
            recorder_.start(recording_file_, info.sample_rate, info.channels);
        }
        catch (...)
        {
            input_.stop();
            throw;
        }
        return info;
    }

    take audio_engine::stop_recording()
    {
        if (!recorder_.recording())
            throw engine_error("No se está grabando.");

        input_.stop();
        recorder_.stop();

        take result{"toma-" + std::to_string(next_take_++), recording_file_, recorder_.recorded(),
                    recorder_.sample_rate(), recorder_.channels()};
        if (result.length <= 0)
        {
            recording_file_.deleteFile();
            throw engine_error("La grabación quedó vacía. Revisa que el micrófono funcione.");
        }
        takes_[result.id] = result;
        return result;
    }

    const take& audio_engine::find_take(const std::string& take_id) const
    {
        auto it = takes_.find(take_id);
        if (it == takes_.end())
            throw engine_error("No se encontró la grabación.");
        return it->second;
    }

    void audio_engine::discard_take(const std::string& take_id)
    {
        auto it = takes_.find(take_id);
        if (it == takes_.end())
            return; // ya se usó o se descartó
        it->second.file.deleteFile();
        takes_.erase(it);
    }

    juce::File audio_engine::claim_take(const std::string& take_id)
    {
        const juce::File file = find_take(take_id).file;
        takes_.erase(take_id);
        return file;
    }

    prepared_import audio_engine::prepare_take(const std::string& project_folder, const std::string& take_path)
    {
        const juce::File source(juce::String::fromUTF8(take_path.c_str()));
        if (!source.existsAsFile())
            throw engine_error("No se encontró el archivo de la grabación.");

        // Primero se decodifica: si falla, la toma no se mueve.
        decoded_audio audio = decode_file(source, core::project_sample_rate);

        const juce::File audio_folder = juce::File(juce::String::fromUTF8(project_folder.c_str())).getChildFile("audio");
        if (!audio_folder.createDirectory())
            throw engine_error("No se pudo crear la carpeta audio del proyecto.");

        const juce::File destination = free_file(audio_folder, juce::String::fromUTF8("Grabación"), ".wav");
        if (!source.moveFileTo(destination))
            throw engine_error("No se pudo guardar la grabación en el proyecto.");

        return {destination.getFileName().toStdString(), destination.getFileNameWithoutExtension().toStdString(),
                std::move(audio)};
    }

    std::shared_ptr<const juce::AudioBuffer<float>> audio_engine::decode_preview(const std::string& path)
    {
        const juce::File file(juce::String::fromUTF8(path.c_str()));
        if (!file.existsAsFile())
            throw engine_error("No se encontró el archivo " + file.getFileName().toStdString() + ".");
        return decode_file(file, core::project_sample_rate).buffer;
    }
}
