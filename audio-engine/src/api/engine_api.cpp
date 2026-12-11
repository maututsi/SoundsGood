#include "engine_api.h"

#include <cmath>

#include <juce_core/juce_core.h>

#include "audio/analysis/waveform_peaks.h"
#include "audio/audio_engine.h"
#include "audio/export/exporter.h"
#include "audio/playback/playback_graph.h"

#ifndef SOUNDSGOOD_VERSION
#error "SOUNDSGOOD_VERSION debe definirse desde CMake"
#endif

namespace soundsgood::api
{
    engine_version get_version()
    {
        return {
            SOUNDSGOOD_VERSION,
            juce::SystemStats::getJUCEVersion().toStdString()
        };
    }

    namespace
    {
        project_state to_state(const core::project& model)
        {
            project_state state;
            state.id = model.id();
            state.sample_rate = core::project_sample_rate;
            state.length = model.length();

            for (const auto& source : model.sources())
                state.sources.push_back({source.id, source.file_name, source.length, source.channels});

            for (const auto& track : model.tracks())
            {
                track_state t{track.id, track.name, track.muted, {}};
                for (const auto& clip : track.clips)
                    t.clips.push_back({clip.id, clip.source_id, clip.timeline_start, clip.source_start, clip.length(), clip.gain_db, clip.fade_in, clip.fade_out, clip.smooth_fades, clip.echo, clip.reverb, clip.speed});
                state.tracks.push_back(std::move(t));
            }
            return state;
        }
    }

    engine::engine() : impl_(std::make_unique<audio::audio_engine>()) {}

    engine::~engine() = default;

    output_state engine::start_output(bool force_virtual)
    {
        const auto info = impl_->start_output(force_virtual);
        return {info.device_name, info.virtual_device};
    }

    void engine::stop_output()
    {
        impl_->stop_output();
    }

    project_state engine::open_project(const std::string& project_id, const std::string& folder)
    {
        impl_->open_project(project_id, folder);
        return project(project_id);
    }

    project_state engine::project(const std::string& project_id) const
    {
        auto state = to_state(impl_->project(project_id));
        state.can_undo = impl_->history(project_id).can_undo();
        state.can_redo = impl_->history(project_id).can_redo();
        state.dirty = impl_->dirty(project_id);
        state.missing_files = impl_->missing_files(project_id);
        return state;
    }

    open_handle engine::prepare_open(const std::string& project_id, const std::string& folder)
    {
        return std::make_shared<audio::prepared_project>(audio::audio_engine::load_project(project_id, folder));
    }

    project_state engine::finish_open(const std::string& project_id, const std::string& folder, open_handle loaded)
    {
        impl_->add_opened(project_id, folder, std::move(*loaded));
        return project(project_id);
    }

    bool engine::is_open(const std::string& project_id) const
    {
        return impl_->is_open(project_id);
    }

    std::vector<std::string> engine::open_projects() const
    {
        return impl_->open_projects();
    }

    project_state engine::save_project(const std::string& project_id, const std::string& folder)
    {
        impl_->save_project(project_id, folder);
        return project(project_id);
    }

    void engine::close_project(const std::string& project_id)
    {
        impl_->close_project(project_id);
    }

    mix_handle engine::mix(const std::string& project_id) const
    {
        return impl_->mix_graph(project_id);
    }

    std::vector<float> engine::compute_mix_peaks(const mix_handle& mix, int count)
    {
        return audio::audio_engine::compute_mix_peaks(*mix, count);
    }

    namespace
    {
        static_assert(static_cast<int>(export_format::ogg) == static_cast<int>(audio::export_format::ogg));
        static_assert(static_cast<int>(export_quality::maximum) == static_cast<int>(audio::export_quality::maximum));

        audio::export_settings export_settings_of(export_format format, export_quality quality)
        {
            return {static_cast<audio::export_format>(format), static_cast<audio::export_quality>(quality)};
        }
    }

    std::int64_t engine::export_mix(const mix_handle& mix, export_format format, export_quality quality,
                                    const std::string& path, const std::function<void(double)>& progress,
                                    const std::atomic<bool>& cancel)
    {
        const auto file = juce::File(juce::String::fromUTF8(path.c_str()));
        if (!juce::File::isAbsolutePath(file.getFullPathName()))
            throw engine_error("La ruta del archivo debe ser absoluta.");
        return audio::export_mix(*mix, export_settings_of(format, quality), file, progress, cancel);
    }

    export_estimate engine::estimate_export(const mix_handle& mix, export_format format)
    {
        return {audio::estimate_export_size(*mix, export_settings_of(format, export_quality::light)),
                audio::estimate_export_size(*mix, export_settings_of(format, export_quality::recommended)),
                audio::estimate_export_size(*mix, export_settings_of(format, export_quality::maximum))};
    }

    edit_handle engine::begin_edit(const std::string& id, std::optional<core::edit> operation, bool redo)
    { return impl_->begin_edit(id, std::move(operation), redo); }
    void engine::process_edit(const edit_handle& job) { audio::audio_engine::process_edit(*job); }
    project_state engine::finish_edit(const edit_handle& job)
    { return project(impl_->finish_edit(*job).id()); }

    project_state engine::execute(const std::string& id, core::edit operation)
    {
        impl_->execute(id, std::move(operation));
        return project(id);
    }

    project_state engine::undo(const std::string& id)
    {
        impl_->undo(id);
        return project(id);
    }

    project_state engine::redo(const std::string& id)
    {
        impl_->redo(id);
        return project(id);
    }

    void engine::copy_clip(const std::string& project_id, const std::string& clip_id)
    {
        impl_->copy_clip(project_id, clip_id);
    }

    bool engine::has_copied_clip() const { return impl_->has_copied_clip(); }

    paste_handle engine::begin_paste(const std::string& project_id, const std::string& track_id,
                                     const std::string& track_name, std::int64_t timeline_start)
    {
        return impl_->begin_paste(project_id, track_id, track_name, timeline_start);
    }

    void engine::process_paste(const paste_handle& paste) { audio::audio_engine::process_paste(*paste); }

    project_state engine::finish_paste(const paste_handle& paste)
    {
        return project(impl_->finish_paste(*paste).id());
    }

    std::string engine::project_folder(const std::string& project_id) const
    {
        return impl_->project_folder(project_id);
    }

    import_handle engine::prepare_import(const std::string& project_folder, const std::string& file_path)
    {
        return std::make_shared<audio::prepared_import>(audio::audio_engine::prepare_import(project_folder, file_path));
    }

    project_state engine::add_import(const std::string& project_id, import_handle import)
    {
        impl_->add_import(project_id, std::move(*import));
        return project(project_id);
    }

    source_buffer engine::source(const std::string& project_id, const std::string& source_id) const
    {
        return impl_->source_buffer(project_id, source_id);
    }

    std::vector<float> engine::compute_peaks(const source_buffer& source, int samples_per_peak)
    {
        return audio::compute_peaks(*source, samples_per_peak);
    }

    void engine::set_active_project(const std::string& project_id)
    {
        impl_->set_active_project(project_id);
    }

    transport_state engine::play()
    {
        impl_->playback().play();
        return transport();
    }

    transport_state engine::pause()
    {
        impl_->playback().pause();
        return transport();
    }

    transport_state engine::seek(double seconds)
    {
        impl_->playback().seek(static_cast<std::int64_t>(std::llround(seconds * core::project_sample_rate)));
        return transport();
    }

    transport_state engine::transport() const
    {
        auto state = playback_snapshot();
        state.project_id = impl_->active_project();
        return state;
    }

    transport_state engine::playback_snapshot() const
    {
        const auto snapshot = impl_->playback().snapshot();
        return {{}, snapshot.playing, snapshot.position, snapshot.length, core::project_sample_rate};
    }
}

namespace soundsgood::api
{
    input_state engine::start_recording(bool simulated)
    {
        const auto info = impl_->start_recording(simulated);
        return {info.device_name, info.simulated, info.sample_rate, info.channels};
    }

    take_state engine::stop_recording()
    {
        const auto take = impl_->stop_recording();
        return {take.id, take.length, take.sample_rate, take.channels};
    }

    recording_state engine::recording_snapshot() const
    {
        const auto& recorder = impl_->recording();
        const bool recording = recorder.recording();
        return {recording, recording ? recorder.level() : 0.0f, recorder.recorded(), recorder.sample_rate()};
    }

    std::string engine::take_path(const std::string& take_id) const
    {
        return impl_->find_take(take_id).file.getFullPathName().toStdString();
    }

    void engine::discard_take(const std::string& take_id)
    {
        impl_->discard_take(take_id);
    }

    std::string engine::claim_take(const std::string& take_id)
    {
        return impl_->claim_take(take_id).getFullPathName().toStdString();
    }

    import_handle engine::prepare_take(const std::string& project_folder, const std::string& take_path)
    {
        return std::make_shared<audio::prepared_import>(audio::audio_engine::prepare_take(project_folder, take_path));
    }

    source_buffer engine::decode_preview(const std::string& path)
    {
        return audio::audio_engine::decode_preview(path);
    }

    preview_state engine::set_preview(source_buffer audio)
    {
        impl_->preview().set_source(std::move(audio));
        return preview_snapshot();
    }

    preview_state engine::preview_play()
    {
        impl_->preview().play();
        return preview_snapshot();
    }

    preview_state engine::preview_pause()
    {
        impl_->preview().pause();
        return preview_snapshot();
    }

    preview_state engine::preview_seek(double seconds)
    {
        impl_->preview().seek(static_cast<std::int64_t>(std::llround(seconds * core::project_sample_rate)));
        return preview_snapshot();
    }

    preview_state engine::preview_stop()
    {
        impl_->preview().set_source(nullptr);
        return preview_snapshot();
    }

    preview_state engine::preview_snapshot() const
    {
        const auto snapshot = impl_->preview().snapshot();
        return {snapshot.playing, snapshot.position, snapshot.length, core::project_sample_rate};
    }
}
