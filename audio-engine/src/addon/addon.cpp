// Bindings de N-API. Este archivo solo traduce entre JS y la capa api/;
// la lógica del motor no va aquí.
//
// Hilos:
// - Todas las funciones exportadas corren en el hilo principal de Node.
// - openProject, importFile, pasteClip, getPeaks, getMixPeaks, commitTake, previewFile,
//   previewTake, exportProject y estimateExport hacen el trabajo pesado en hilos
//   de libuv (AsyncWorker) y regresan una Promise. exportProject avisa su avance
//   con AsyncProgressWorker.
// - Hilos "notificadores" leen el estado del transporte, de la vista previa y de
//   la grabación (solo atómicos) unas 30 veces por segundo y lo mandan a JS con
//   una ThreadSafeFunction.

#include <napi.h>

#include <atomic>
#include <cmath>
#include <chrono>
#include <functional>
#include <memory>
#include <thread>

#include <juce_events/juce_events.h>

#include "api/engine_api.h"

using namespace soundsgood;

namespace
{
    std::unique_ptr<api::engine> engine;

    // ---------------------------------------------------------------------
    // Conversión a objetos de JS
    // ---------------------------------------------------------------------

    Napi::Number number(Napi::Env env, std::int64_t value)
    {
        return Napi::Number::New(env, static_cast<double>(value));
    }

    Napi::Object to_js(Napi::Env env, const api::project_state& state)
    {
        Napi::Object result = Napi::Object::New(env);
        result.Set("id", state.id);
        result.Set("sampleRate", state.sample_rate);
        result.Set("length", number(env, state.length));

        result.Set("canUndo", state.can_undo);
        result.Set("dirty", state.dirty);
        Napi::Array missing = Napi::Array::New(env, state.missing_files.size());
        for (uint32_t i = 0; i < state.missing_files.size(); ++i)
            missing.Set(i, state.missing_files[i]);
        result.Set("missingFiles", missing);
        result.Set("canRedo", state.can_redo);
        Napi::Array sources = Napi::Array::New(env, state.sources.size());
        for (uint32_t i = 0; i < state.sources.size(); ++i)
        {
            const auto& s = state.sources[i];
            Napi::Object source = Napi::Object::New(env);
            source.Set("id", s.id);
            source.Set("fileName", s.file_name);
            source.Set("length", number(env, s.length));
            source.Set("channels", s.channels);
            sources.Set(i, source);
        }
        result.Set("sources", sources);

        Napi::Array tracks = Napi::Array::New(env, state.tracks.size());
        for (uint32_t i = 0; i < state.tracks.size(); ++i)
        {
            const auto& t = state.tracks[i];
            Napi::Object track = Napi::Object::New(env);
            track.Set("id", t.id);
            track.Set("name", t.name);
            track.Set("muted", t.muted);

            Napi::Array clips = Napi::Array::New(env, t.clips.size());
            for (uint32_t j = 0; j < t.clips.size(); ++j)
            {
                const auto& c = t.clips[j];
                Napi::Object clip = Napi::Object::New(env);
                clip.Set("id", c.id);
                clip.Set("sourceId", c.source_id);
                clip.Set("timelineStart", number(env, c.timeline_start));
                clip.Set("sourceStart", number(env, c.source_start));
                clip.Set("length", number(env, c.length));
                clip.Set("gainDb", c.gain_db);
                clip.Set("speed", c.speed);
                clip.Set("echo", c.echo);
                clip.Set("reverb", c.reverb);
                clip.Set("fadeIn", number(env, c.fade_in));
                clip.Set("fadeOut", number(env, c.fade_out));
                clip.Set("smoothFades", c.smooth_fades);
                clips.Set(j, clip);
            }
            track.Set("clips", clips);
            tracks.Set(i, track);
        }
        result.Set("tracks", tracks);
        return result;
    }

    Napi::Object to_js(Napi::Env env, const api::transport_state& state)
    {
        Napi::Object result = Napi::Object::New(env);
        result.Set("projectId", state.project_id);
        result.Set("playing", state.playing);
        result.Set("position", number(env, state.position));
        result.Set("length", number(env, state.length));
        result.Set("sampleRate", state.sample_rate);
        return result;
    }

    Napi::Object to_js(Napi::Env env, const api::preview_state& state)
    {
        Napi::Object result = Napi::Object::New(env);
        result.Set("playing", state.playing);
        result.Set("position", number(env, state.position));
        result.Set("length", number(env, state.length));
        result.Set("sampleRate", state.sample_rate);
        return result;
    }

    Napi::Object to_js(Napi::Env env, const api::recording_state& state)
    {
        Napi::Object result = Napi::Object::New(env);
        result.Set("recording", state.recording);
        result.Set("level", state.level);
        result.Set("position", number(env, state.position));
        result.Set("sampleRate", state.sample_rate);
        return result;
    }

    Napi::Object to_js(Napi::Env env, const api::take_state& take)
    {
        Napi::Object result = Napi::Object::New(env);
        result.Set("id", take.id);
        result.Set("length", number(env, take.length));
        result.Set("sampleRate", take.sample_rate);
        result.Set("channels", take.channels);
        return result;
    }

    // ---------------------------------------------------------------------
    // Utilidades
    // ---------------------------------------------------------------------

    std::string string_arg(const Napi::CallbackInfo& info, size_t index, const char* name)
    {
        if (info.Length() <= index || !info[index].IsString())
            throw Napi::TypeError::New(info.Env(), std::string("Falta el argumento ") + name + " (texto)");
        return info[index].As<Napi::String>().Utf8Value();
    }

    double number_arg(const Napi::CallbackInfo& info, size_t index, const char* name)
    {
        if (info.Length() <= index || !info[index].IsNumber())
            throw Napi::TypeError::New(info.Env(), std::string("Falta el argumento ") + name + " (número)");
        return info[index].As<Napi::Number>().DoubleValue();
    }

    api::engine& require_engine(Napi::Env env)
    {
        if (!engine)
            throw Napi::Error::New(env, "El motor de audio ya se cerró.");
        return *engine;
    }

    /** Convierte excepciones de C++ en errores de JS con el mismo mensaje. */
    template <typename F>
    Napi::Value guarded(const Napi::CallbackInfo& info, F&& body)
    {
        try
        {
            return body();
        }
        catch (const Napi::Error&)
        {
            throw;
        }
        catch (const std::exception& error)
        {
            throw Napi::Error::New(info.Env(), error.what());
        }
    }

    // ---------------------------------------------------------------------
    // Trabajo en hilos de libuv
    // ---------------------------------------------------------------------

    class edit_worker : public Napi::AsyncWorker
    {
    public:
        edit_worker(Napi::Env env, api::edit_handle job)
            : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)), job_(std::move(job)) {}
        Napi::Promise promise() const { return deferred_.Promise(); }
        void Execute() override {
            try { api::engine::process_edit(job_); }
            catch (const std::exception& error) { SetError(error.what()); }
        }
        void OnOK() override {
            try { deferred_.Resolve(to_js(Env(), require_engine(Env()).finish_edit(job_))); }
            catch (const std::exception& error) { deferred_.Reject(Napi::Error::New(Env(), error.what()).Value()); }
        }
        void OnError(const Napi::Error& error) override { deferred_.Reject(error.Value()); }
    private:
        Napi::Promise::Deferred deferred_;
        api::edit_handle job_;
    };

    class paste_worker : public Napi::AsyncWorker
    {
    public:
        paste_worker(Napi::Env env, api::paste_handle paste)
            : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)), paste_(std::move(paste)) {}
        Napi::Promise promise() const { return deferred_.Promise(); }
        void Execute() override {
            try { api::engine::process_paste(paste_); }
            catch (const std::exception& error) { SetError(error.what()); }
        }
        void OnOK() override {
            try { deferred_.Resolve(to_js(Env(), require_engine(Env()).finish_paste(paste_))); }
            catch (const std::exception& error) { deferred_.Reject(Napi::Error::New(Env(), error.what()).Value()); }
        }
        void OnError(const Napi::Error& error) override { deferred_.Reject(error.Value()); }
    private:
        Napi::Promise::Deferred deferred_;
        api::paste_handle paste_;
    };

    class import_worker : public Napi::AsyncWorker
    {
    public:
        import_worker(Napi::Env env, std::string project_id, std::string folder, std::string path)
            : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)),
              project_id_(std::move(project_id)), folder_(std::move(folder)), path_(std::move(path))
        {
        }

        Napi::Promise promise() const { return deferred_.Promise(); }

        void Execute() override
        {
            try
            {
                import_ = api::engine::prepare_import(folder_, path_);
            }
            catch (const std::exception& error)
            {
                SetError(error.what());
            }
        }

        void OnOK() override
        {
            Napi::Env env = Env();
            try
            {
                deferred_.Resolve(to_js(env, require_engine(env).add_import(project_id_, import_)));
            }
            catch (const Napi::Error& error)
            {
                deferred_.Reject(error.Value());
            }
            catch (const std::exception& error)
            {
                deferred_.Reject(Napi::Error::New(env, error.what()).Value());
            }
        }

        void OnError(const Napi::Error& error) override { deferred_.Reject(error.Value()); }

    private:
        Napi::Promise::Deferred deferred_;
        std::string project_id_, folder_, path_;
        api::import_handle import_;
    };

    class peaks_worker : public Napi::AsyncWorker
    {
    public:
        peaks_worker(Napi::Env env, api::source_buffer source, int samples_per_peak)
            : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)),
              source_(std::move(source)), samples_per_peak_(samples_per_peak)
        {
        }

        Napi::Promise promise() const { return deferred_.Promise(); }

        void Execute() override
        {
            try
            {
                peaks_ = api::engine::compute_peaks(source_, samples_per_peak_);
            }
            catch (const std::exception& error)
            {
                SetError(error.what());
            }
        }

        void OnOK() override
        {
            Napi::Float32Array array = Napi::Float32Array::New(Env(), peaks_.size());
            std::copy(peaks_.begin(), peaks_.end(), array.Data());
            deferred_.Resolve(array);
        }

        void OnError(const Napi::Error& error) override { deferred_.Reject(error.Value()); }

    private:
        Napi::Promise::Deferred deferred_;
        api::source_buffer source_;
        int samples_per_peak_;
        std::vector<float> peaks_;
    };

    /** Lee project.json y decodifica el audio; luego registra el proyecto. */
    class open_worker : public Napi::AsyncWorker
    {
    public:
        open_worker(Napi::Env env, std::string project_id, std::string folder)
            : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)),
              project_id_(std::move(project_id)), folder_(std::move(folder))
        {
        }

        Napi::Promise promise() const { return deferred_.Promise(); }

        void Execute() override
        {
            try
            {
                loaded_ = api::engine::prepare_open(project_id_, folder_);
            }
            catch (const std::exception& error)
            {
                SetError(error.what());
            }
        }

        void OnOK() override
        {
            Napi::Env env = Env();
            try
            {
                // Si otro pedido lo abrió mientras tanto, se queda el que ya estaba.
                deferred_.Resolve(to_js(env, require_engine(env).finish_open(project_id_, folder_, loaded_)));
            }
            catch (const Napi::Error& error)
            {
                deferred_.Reject(error.Value());
            }
            catch (const std::exception& error)
            {
                deferred_.Reject(Napi::Error::New(env, error.what()).Value());
            }
        }

        void OnError(const Napi::Error& error) override { deferred_.Reject(error.Value()); }

    private:
        Napi::Promise::Deferred deferred_;
        std::string project_id_, folder_;
        api::open_handle loaded_;
    };

    /** Picos de la mezcla para la miniatura de Inicio y Mis proyectos. */
    class mix_peaks_worker : public Napi::AsyncWorker
    {
    public:
        mix_peaks_worker(Napi::Env env, api::mix_handle mix, int count)
            : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)), mix_(std::move(mix)),
              count_(count)
        {
        }

        Napi::Promise promise() const { return deferred_.Promise(); }

        void Execute() override
        {
            try
            {
                peaks_ = api::engine::compute_mix_peaks(mix_, count_);
            }
            catch (const std::exception& error)
            {
                SetError(error.what());
            }
        }

        void OnOK() override
        {
            Napi::Float32Array array = Napi::Float32Array::New(Env(), peaks_.size());
            std::copy(peaks_.begin(), peaks_.end(), array.Data());
            deferred_.Resolve(array);
        }

        void OnError(const Napi::Error& error) override { deferred_.Reject(error.Value()); }

    private:
        Napi::Promise::Deferred deferred_;
        api::mix_handle mix_;
        int count_;
        std::vector<float> peaks_;
    };

    /** "Usar" la toma: la mueve al proyecto y la decodifica, luego la agrega como pista. */
    class commit_take_worker : public Napi::AsyncWorker
    {
    public:
        commit_take_worker(Napi::Env env, std::string project_id, std::string folder, std::string take_path)
            : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)),
              project_id_(std::move(project_id)), folder_(std::move(folder)), take_path_(std::move(take_path))
        {
        }

        Napi::Promise promise() const { return deferred_.Promise(); }

        void Execute() override
        {
            try
            {
                import_ = api::engine::prepare_take(folder_, take_path_);
            }
            catch (const std::exception& error)
            {
                SetError(error.what());
            }
        }

        void OnOK() override
        {
            Napi::Env env = Env();
            try
            {
                deferred_.Resolve(to_js(env, require_engine(env).add_import(project_id_, import_)));
            }
            catch (const Napi::Error& error)
            {
                deferred_.Reject(error.Value());
            }
            catch (const std::exception& error)
            {
                deferred_.Reject(Napi::Error::New(env, error.what()).Value());
            }
        }

        void OnError(const Napi::Error& error) override { deferred_.Reject(error.Value()); }

    private:
        Napi::Promise::Deferred deferred_;
        std::string project_id_, folder_, take_path_;
        api::import_handle import_;
    };

    /**
     * Cada pedido de vista previa tiene un número. Si llega otro (o se detiene)
     * antes de terminar de decodificar, el anterior ya no cambia lo que suena.
     */
    std::uint64_t preview_request = 0;

    class preview_worker : public Napi::AsyncWorker
    {
    public:
        preview_worker(Napi::Env env, std::string path, std::uint64_t request)
            : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)), path_(std::move(path)),
              request_(request)
        {
        }

        Napi::Promise promise() const { return deferred_.Promise(); }

        void Execute() override
        {
            try
            {
                audio_ = api::engine::decode_preview(path_);
            }
            catch (const std::exception& error)
            {
                SetError(error.what());
            }
        }

        void OnOK() override
        {
            Napi::Env env = Env();
            try
            {
                auto& e = require_engine(env);
                if (request_ == preview_request)
                {
                    e.set_preview(audio_);
                    deferred_.Resolve(to_js(env, e.preview_play()));
                }
                else
                {
                    deferred_.Resolve(to_js(env, e.preview_snapshot()));
                }
            }
            catch (const Napi::Error& error)
            {
                deferred_.Reject(error.Value());
            }
            catch (const std::exception& error)
            {
                deferred_.Reject(Napi::Error::New(env, error.what()).Value());
            }
        }

        void OnError(const Napi::Error& error) override { deferred_.Reject(error.Value()); }

    private:
        Napi::Promise::Deferred deferred_;
        std::string path_;
        std::uint64_t request_;
        api::source_buffer audio_;
    };

    // ---------------------------------------------------------------------
    // Notificaciones (transporte, vista previa y grabación)
    // ---------------------------------------------------------------------

    /**
     * Lee un estado con `read` (solo atómicos) ~30 veces por segundo en un hilo
     * propio y, si cambió, lo manda a JS.
     */
    template <typename State>
    class state_notifier
    {
    public:
        using reader = std::function<State()>;
        using comparer = std::function<bool(const State&, const State&)>;

        state_notifier(const char* name, reader read, comparer same) : name_(name), read_(std::move(read)), same_(std::move(same)) {}

        void start(Napi::Env env, Napi::Function callback)
        {
            stop();
            tsfn_ = Napi::ThreadSafeFunction::New(env, callback, name_, 0, 1);
            tsfn_.Unref(env); // no mantiene vivo el proceso de Node
            running_ = true;
            thread_ = std::thread([this] { run(); });
        }

        void stop()
        {
            if (running_.exchange(false) && thread_.joinable())
                thread_.join();
            if (tsfn_)
            {
                tsfn_.Release();
                tsfn_ = {};
            }
        }

    private:
        void run()
        {
            State last{};
            bool first = true;
            while (running_.load())
            {
                const State state = read_();
                if (first || !same_(state, last))
                {
                    auto* data = new State(state);
                    const napi_status status = tsfn_.NonBlockingCall(
                        data, [](Napi::Env env, Napi::Function callback, State* value) {
                            std::unique_ptr<State> owned(value);
                            if (env != nullptr && !callback.IsEmpty())
                                callback.Call({to_js(env, *owned)});
                        });
                    if (status != napi_ok)
                        delete data;
                    last = state;
                    first = false;
                }
                std::this_thread::sleep_for(std::chrono::milliseconds(33));
            }
        }

        const char* name_;
        reader read_;
        comparer same_;
        Napi::ThreadSafeFunction tsfn_;
        std::thread thread_;
        std::atomic<bool> running_{false};
    };

    state_notifier<api::transport_state> notifier(
        "soundsgood-transport", [] { return engine->playback_snapshot(); },
        [](const api::transport_state& a, const api::transport_state& b) {
            return a.playing == b.playing && a.position == b.position && a.length == b.length;
        });

    state_notifier<api::preview_state> preview_notifier(
        "soundsgood-preview", [] { return engine->preview_snapshot(); },
        [](const api::preview_state& a, const api::preview_state& b) {
            return a.playing == b.playing && a.position == b.position && a.length == b.length;
        });

    state_notifier<api::recording_state> recording_notifier(
        "soundsgood-recording", [] { return engine->recording_snapshot(); },
        [](const api::recording_state& a, const api::recording_state& b) {
            // Mientras se graba, el nivel cambia en cada bloque: siempre se manda.
            return !a.recording && !b.recording && a.position == b.position;
        });

    // ---------------------------------------------------------------------
    // Funciones exportadas
    // ---------------------------------------------------------------------

    Napi::Value get_version(const Napi::CallbackInfo& info)
    {
        Napi::Env env = info.Env();
        const auto version = api::get_version();

        Napi::Object result = Napi::Object::New(env);
        result.Set("engine", version.engine);
        result.Set("juce", version.juce);
        return result;
    }

    Napi::Value start_output(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const bool force_virtual = info.Length() > 0 && info[0].ToBoolean().Value();
            const auto output = require_engine(info.Env()).start_output(force_virtual);
            Napi::Object result = Napi::Object::New(info.Env());
            result.Set("deviceName", output.device_name);
            result.Set("virtualDevice", output.virtual_device);
            return result;
        });
    }

    Napi::Value open_project(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const auto id = string_arg(info, 0, "projectId");
            const auto folder = string_arg(info, 1, "folder");
            auto& e = require_engine(info.Env());
            // Si ya está abierto, no se vuelve a leer de disco.
            if (e.is_open(id))
            {
                auto deferred = Napi::Promise::Deferred::New(info.Env());
                deferred.Resolve(to_js(info.Env(), e.project(id)));
                return deferred.Promise();
            }
            auto* worker = new open_worker(info.Env(), id, folder);
            const auto promise = worker->promise();
            worker->Queue();
            return promise;
        });
    }

    Napi::Value save_project(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const auto id = string_arg(info, 0, "projectId");
            const std::string folder = info.Length() > 1 && info[1].IsString() ? info[1].As<Napi::String>().Utf8Value() : "";
            return to_js(info.Env(), require_engine(info.Env()).save_project(id, folder));
        });
    }

    Napi::Value close_project(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            require_engine(info.Env()).close_project(string_arg(info, 0, "projectId"));
            return info.Env().Undefined();
        });
    }

    Napi::Value list_open_projects(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const auto ids = require_engine(info.Env()).open_projects();
            Napi::Array result = Napi::Array::New(info.Env(), ids.size());
            for (uint32_t i = 0; i < ids.size(); ++i)
                result.Set(i, ids[i]);
            return result;
        });
    }

    Napi::Value get_mix_peaks(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const auto id = string_arg(info, 0, "projectId");
            const int count = static_cast<int>(number_arg(info, 1, "count"));
            if (count < 1 || count > 10000)
                throw Napi::RangeError::New(info.Env(), "count debe estar entre 1 y 10000");
            auto* worker = new mix_peaks_worker(info.Env(), require_engine(info.Env()).mix(id), count);
            const auto promise = worker->promise();
            worker->Queue();
            return promise;
        });
    }

    // ---------------------------------------------------------------------
    // Exportar ("Compartir tu audio")
    // ---------------------------------------------------------------------

    /** Bandera de la exportación en curso (solo una a la vez); null si no hay. */
    std::shared_ptr<std::atomic<bool>> export_cancel;

    api::export_format read_export_format(Napi::Env env, Napi::Value value)
    {
        const auto text = value.IsString() ? value.As<Napi::String>().Utf8Value() : std::string();
        if (text == "wav") return api::export_format::wav;
        if (text == "flac") return api::export_format::flac;
        if (text == "ogg") return api::export_format::ogg;
        throw Napi::TypeError::New(env, "El formato debe ser wav, flac u ogg");
    }

    api::export_quality read_export_quality(Napi::Env env, Napi::Value value)
    {
        const auto text = value.IsString() ? value.As<Napi::String>().Utf8Value() : std::string();
        if (text == "light") return api::export_quality::light;
        if (text == "recommended") return api::export_quality::recommended;
        if (text == "maximum") return api::export_quality::maximum;
        throw Napi::TypeError::New(env, "La calidad debe ser light, recommended o maximum");
    }

    class export_worker : public Napi::AsyncProgressWorker<double>
    {
    public:
        export_worker(Napi::Env env, api::mix_handle mix, api::export_format format, api::export_quality quality,
                      std::string path, Napi::Value on_progress, std::shared_ptr<std::atomic<bool>> cancel)
            : Napi::AsyncProgressWorker<double>(env), deferred_(Napi::Promise::Deferred::New(env)),
              mix_(std::move(mix)), format_(format), quality_(quality), path_(std::move(path)),
              cancel_(std::move(cancel))
        {
            if (on_progress.IsFunction())
                on_progress_ = Napi::Persistent(on_progress.As<Napi::Function>());
        }

        Napi::Promise promise() const { return deferred_.Promise(); }

        void Execute(const ExecutionProgress& progress) override
        {
            try
            {
                bytes_ = api::engine::export_mix(mix_, format_, quality_, path_,
                                                 [&](double fraction) { progress.Send(&fraction, 1); }, *cancel_);
            }
            catch (const std::exception& error)
            {
                SetError(error.what());
            }
        }

        void OnProgress(const double* data, size_t count) override
        {
            if (count > 0 && !on_progress_.IsEmpty())
                on_progress_.Call({Napi::Number::New(Env(), data[count - 1])});
        }

        void OnOK() override
        {
            finish();
            Napi::Object result = Napi::Object::New(Env());
            result.Set("bytes", number(Env(), bytes_));
            deferred_.Resolve(result);
        }

        void OnError(const Napi::Error& error) override
        {
            finish();
            if (cancel_->load())
            {
                auto cancelled = Napi::Error::New(Env(), "Se canceló la exportación.");
                cancelled.Set("code", Napi::String::New(Env(), "EXPORT_CANCELLED"));
                deferred_.Reject(cancelled.Value());
            }
            else
                deferred_.Reject(error.Value());
        }

    private:
        void finish()
        {
            if (export_cancel == cancel_)
                export_cancel.reset();
        }

        Napi::Promise::Deferred deferred_;
        api::mix_handle mix_;
        api::export_format format_;
        api::export_quality quality_;
        std::string path_;
        std::shared_ptr<std::atomic<bool>> cancel_;
        Napi::FunctionReference on_progress_;
        std::int64_t bytes_ = 0;
    };

    class estimate_worker : public Napi::AsyncWorker
    {
    public:
        estimate_worker(Napi::Env env, api::mix_handle mix, api::export_format format)
            : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)), mix_(std::move(mix)),
              format_(format)
        {
        }

        Napi::Promise promise() const { return deferred_.Promise(); }

        void Execute() override
        {
            try
            {
                estimate_ = api::engine::estimate_export(mix_, format_);
            }
            catch (const std::exception& error)
            {
                SetError(error.what());
            }
        }

        void OnOK() override
        {
            Napi::Object result = Napi::Object::New(Env());
            result.Set("light", number(Env(), estimate_.light));
            result.Set("recommended", number(Env(), estimate_.recommended));
            result.Set("maximum", number(Env(), estimate_.maximum));
            deferred_.Resolve(result);
        }

        void OnError(const Napi::Error& error) override { deferred_.Reject(error.Value()); }

    private:
        Napi::Promise::Deferred deferred_;
        api::mix_handle mix_;
        api::export_format format_;
        api::export_estimate estimate_;
    };

    /** exportProject(projectId, path, { format, quality }, onProgress?) -> Promise<{ bytes }> */
    Napi::Value export_project(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const auto env = info.Env();
            const auto id = string_arg(info, 0, "projectId");
            const auto path = string_arg(info, 1, "path");
            if (info.Length() <= 2 || !info[2].IsObject())
                throw Napi::TypeError::New(env, "Falta el argumento options ({ format, quality })");
            const auto options = info[2].As<Napi::Object>();
            const auto format = read_export_format(env, options.Get("format"));
            const auto quality = read_export_quality(env, options.Get("quality"));
            if (export_cancel)
                throw Napi::Error::New(env, "Ya hay una exportación en curso.");
            auto mix = require_engine(env).mix(id);
            export_cancel = std::make_shared<std::atomic<bool>>(false);
            auto* worker = new export_worker(env, std::move(mix), format, quality, path,
                                             info.Length() > 3 ? info[3] : env.Undefined(), export_cancel);
            const auto promise = worker->promise();
            worker->Queue();
            return promise;
        });
    }

    /** Pide cancelar la exportación en curso. Regresa false si no había ninguna. */
    Napi::Value cancel_export(const Napi::CallbackInfo& info)
    {
        if (!export_cancel)
            return Napi::Boolean::New(info.Env(), false);
        export_cancel->store(true);
        return Napi::Boolean::New(info.Env(), true);
    }

    /** estimateExport(projectId, format) -> Promise<{ light, recommended, maximum }> en bytes. */
    Napi::Value estimate_export(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const auto env = info.Env();
            const auto id = string_arg(info, 0, "projectId");
            const auto format = read_export_format(env, info.Length() > 1 ? info[1] : env.Undefined());
            auto* worker = new estimate_worker(env, require_engine(env).mix(id), format);
            const auto promise = worker->promise();
            worker->Queue();
            return promise;
        });
    }

    Napi::Value get_project(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            return to_js(info.Env(), require_engine(info.Env()).project(string_arg(info, 0, "projectId")));
        });
    }

    core::edit read_edit(Napi::Env env, Napi::Value value)
    {
        if (!value.IsObject() || value.IsArray() || value.IsNull())
            throw Napi::TypeError::New(env, "Comando inválido");
        auto obj = value.As<Napi::Object>();
        auto text = [&](const char* key) -> std::string {
            auto v = obj.Get(key);
            if (!v.IsString() || v.As<Napi::String>().Utf8Value().empty())
                throw Napi::TypeError::New(env, std::string("Texto inválido: ") + key);
            return v.As<Napi::String>().Utf8Value();
        };
        auto sample = [&](const char* key) -> std::int64_t {
            auto v = obj.Get(key);
            if (!v.IsNumber()) throw Napi::TypeError::New(env, "Se esperaba un sample entero");
            double n = v.As<Napi::Number>().DoubleValue();
            if (!std::isfinite(n) || n < 0 || n > 9007199254740991.0 || std::floor(n) != n)
                throw Napi::RangeError::New(env, "Sample fuera de rango");
            return static_cast<std::int64_t>(n);
        };
        const auto type = text("type");
        if (type == "set_clip_speed") {
            if (!obj.Get("speed").IsNumber()) throw Napi::TypeError::New(env, "La velocidad debe ser numérica");
            return core::set_clip_speed{text("clipId"), obj.Get("speed").As<Napi::Number>().DoubleValue()};
        }
        if (type == "set_clip_effects") {
            if (!obj.Get("echo").IsNumber() || !obj.Get("reverb").IsNumber())
                throw Napi::TypeError::New(env, "Los efectos deben ser numéricos");
            return core::set_clip_effects{text("clipId"), obj.Get("echo").As<Napi::Number>().DoubleValue(), obj.Get("reverb").As<Napi::Number>().DoubleValue()};
        }
        if (type == "set_clip_gain") {
            auto gain_value = obj.Get("gainDb");
            if (!gain_value.IsNumber()) throw Napi::TypeError::New(env, "gainDb debe ser numérico");
            return core::set_clip_gain{text("clipId"), gain_value.As<Napi::Number>().DoubleValue()};
        }
        if (type == "set_clip_fades") {
            if (!obj.Get("smooth").IsBoolean()) throw Napi::TypeError::New(env, "smooth debe ser booleano");
            return core::set_clip_fades{text("clipId"), sample("fadeIn"), sample("fadeOut"), obj.Get("smooth").As<Napi::Boolean>().Value()};
        }
        if (type == "add_track") return core::add_track{text("name")};
        if (type == "remove_track") return core::remove_track{text("trackId")};
        if (type == "set_track_mute") {
            if (!obj.Get("muted").IsBoolean()) throw Napi::TypeError::New(env, "muted debe ser booleano");
            return core::set_track_mute{text("trackId"), obj.Get("muted").As<Napi::Boolean>().Value()};
        }
        if (type == "add_clip") return core::add_clip{text("trackId"), text("sourceId"), sample("timelineStart"), sample("sourceStart"), sample("sourceEnd")};
        if (type == "remove_clip") return core::remove_clip{text("clipId")};
        if (type == "move_clip") return core::move_clip{text("clipId"), text("trackId"), sample("timelineStart")};
        if (type == "split_clip") return core::split_clip{text("clipId"), sample("at")};
        throw Napi::TypeError::New(env, "Tipo de comando desconocido");
    }

    Napi::Value async_edit(const Napi::CallbackInfo& info, int action)
    {
        return guarded(info, [&]() -> Napi::Value {
            auto job = require_engine(info.Env()).begin_edit(string_arg(info, 0, "projectId"),
                action == 0 ? std::optional<core::edit>(read_edit(info.Env(), info[1])) : std::nullopt, action == 2);
            auto* worker = new edit_worker(info.Env(), std::move(job));
            auto promise = worker->promise();
            worker->Queue();
            return promise;
        });
    }
    Napi::Value execute_async(const Napi::CallbackInfo& info) { return async_edit(info, 0); }
    Napi::Value undo_async(const Napi::CallbackInfo& info) { return async_edit(info, 1); }
    Napi::Value redo_async(const Napi::CallbackInfo& info) { return async_edit(info, 2); }

    Napi::Value execute(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            return to_js(info.Env(), require_engine(info.Env()).execute(string_arg(info, 0, "projectId"), read_edit(info.Env(), info[1])));
        });
    }

    Napi::Value undo(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            return to_js(info.Env(), require_engine(info.Env()).undo(string_arg(info, 0, "projectId")));
        });
    }

    Napi::Value redo(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            return to_js(info.Env(), require_engine(info.Env()).redo(string_arg(info, 0, "projectId")));
        });
    }

    Napi::Value copy_clip(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            require_engine(info.Env()).copy_clip(string_arg(info, 0, "projectId"), string_arg(info, 1, "clipId"));
            return info.Env().Undefined();
        });
    }

    Napi::Value has_copied_clip(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            return Napi::Boolean::New(info.Env(), require_engine(info.Env()).has_copied_clip());
        });
    }

    /** pasteClip(projectId, trackId, trackName, timelineStart): trackId vacío = pista nueva. */
    Napi::Value paste_clip(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const auto id = string_arg(info, 0, "projectId");
            const auto track_id = string_arg(info, 1, "trackId");
            const auto track_name = string_arg(info, 2, "trackName");
            const double start = number_arg(info, 3, "timelineStart");
            if (!std::isfinite(start) || start < 0 || start > 9007199254740991.0 || std::floor(start) != start)
                throw Napi::RangeError::New(info.Env(), "Sample fuera de rango");
            if (track_id.empty() && track_name.empty())
                throw Napi::TypeError::New(info.Env(), "Falta el nombre de la pista nueva");
            auto paste = require_engine(info.Env()).begin_paste(id, track_id, track_name, static_cast<std::int64_t>(start));
            auto* worker = new paste_worker(info.Env(), std::move(paste));
            auto promise = worker->promise();
            worker->Queue();
            return promise;
        });
    }

    Napi::Value import_file(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const auto id = string_arg(info, 0, "projectId");
            const auto path = string_arg(info, 1, "path");
            auto* worker = new import_worker(info.Env(), id, require_engine(info.Env()).project_folder(id), path);
            const auto promise = worker->promise();
            worker->Queue();
            return promise;
        });
    }

    Napi::Value get_peaks(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const auto project_id = string_arg(info, 0, "projectId");
            const auto source_id = string_arg(info, 1, "sourceId");
            const int samples_per_peak = static_cast<int>(number_arg(info, 2, "samplesPerPeak"));
            if (samples_per_peak < 1)
                throw Napi::RangeError::New(info.Env(), "samplesPerPeak debe ser al menos 1");

            auto source = require_engine(info.Env()).source(project_id, source_id);
            auto* worker = new peaks_worker(info.Env(), std::move(source), samples_per_peak);
            const auto promise = worker->promise();
            worker->Queue();
            return promise;
        });
    }

    Napi::Value set_active_project(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            auto& e = require_engine(info.Env());
            e.set_active_project(string_arg(info, 0, "projectId"));
            return to_js(info.Env(), e.transport());
        });
    }

    Napi::Value play(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value { return to_js(info.Env(), require_engine(info.Env()).play()); });
    }

    Napi::Value pause(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value { return to_js(info.Env(), require_engine(info.Env()).pause()); });
    }

    Napi::Value seek(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            return to_js(info.Env(), require_engine(info.Env()).seek(number_arg(info, 0, "seconds")));
        });
    }

    Napi::Value get_transport(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value { return to_js(info.Env(), require_engine(info.Env()).transport()); });
    }

    Napi::Value on_transport(const Napi::CallbackInfo& info)
    {
        if (info.Length() < 1 || !info[0].IsFunction())
            throw Napi::TypeError::New(info.Env(), "onTransport necesita una función");
        require_engine(info.Env());
        notifier.start(info.Env(), info[0].As<Napi::Function>());
        return info.Env().Undefined();
    }

    Napi::Function listener_arg(const Napi::CallbackInfo& info, const char* name)
    {
        if (info.Length() < 1 || !info[0].IsFunction())
            throw Napi::TypeError::New(info.Env(), std::string(name) + " necesita una función");
        require_engine(info.Env());
        return info[0].As<Napi::Function>();
    }

    Napi::Value on_preview(const Napi::CallbackInfo& info)
    {
        preview_notifier.start(info.Env(), listener_arg(info, "onPreview"));
        return info.Env().Undefined();
    }

    Napi::Value on_recording(const Napi::CallbackInfo& info)
    {
        recording_notifier.start(info.Env(), listener_arg(info, "onRecording"));
        return info.Env().Undefined();
    }

    Napi::Value start_recording(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            const bool simulated = info.Length() > 0 && info[0].ToBoolean().Value();
            const auto input = require_engine(info.Env()).start_recording(simulated);
            Napi::Object result = Napi::Object::New(info.Env());
            result.Set("deviceName", input.device_name);
            result.Set("simulated", input.simulated);
            result.Set("sampleRate", input.sample_rate);
            result.Set("channels", input.channels);
            return result;
        });
    }

    Napi::Value stop_recording(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value { return to_js(info.Env(), require_engine(info.Env()).stop_recording()); });
    }

    Napi::Value discard_take(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            require_engine(info.Env()).discard_take(string_arg(info, 0, "takeId"));
            return info.Env().Undefined();
        });
    }

    Napi::Value commit_take(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            auto& e = require_engine(info.Env());
            const auto project_id = string_arg(info, 0, "projectId");
            const auto take_id = string_arg(info, 1, "takeId");
            const auto folder = e.project_folder(project_id); // valida que el proyecto esté abierto
            // Si la vista previa está sonando la toma, se suelta antes de moverla.
            ++preview_request;
            e.preview_stop();
            auto* worker = new commit_take_worker(info.Env(), project_id, folder, e.claim_take(take_id));
            const auto promise = worker->promise();
            worker->Queue();
            return promise;
        });
    }

    Napi::Value queue_preview(Napi::Env env, std::string path)
    {
        auto* worker = new preview_worker(env, std::move(path), ++preview_request);
        const auto promise = worker->promise();
        worker->Queue();
        return promise;
    }

    Napi::Value preview_file(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            require_engine(info.Env());
            return queue_preview(info.Env(), string_arg(info, 0, "path"));
        });
    }

    Napi::Value preview_take(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            return queue_preview(info.Env(), require_engine(info.Env()).take_path(string_arg(info, 0, "takeId")));
        });
    }

    Napi::Value preview_play(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value { return to_js(info.Env(), require_engine(info.Env()).preview_play()); });
    }

    Napi::Value preview_pause(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value { return to_js(info.Env(), require_engine(info.Env()).preview_pause()); });
    }

    Napi::Value preview_seek(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            return to_js(info.Env(), require_engine(info.Env()).preview_seek(number_arg(info, 0, "seconds")));
        });
    }

    Napi::Value preview_stop(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value {
            ++preview_request;
            return to_js(info.Env(), require_engine(info.Env()).preview_stop());
        });
    }

    Napi::Value get_preview(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value { return to_js(info.Env(), require_engine(info.Env()).preview_snapshot()); });
    }

    Napi::Value get_recording(const Napi::CallbackInfo& info)
    {
        return guarded(info, [&]() -> Napi::Value { return to_js(info.Env(), require_engine(info.Env()).recording_snapshot()); });
    }

    void shutdown_engine()
    {
        notifier.stop();
        preview_notifier.stop();
        recording_notifier.stop();
        if (engine)
        {
            engine->stop_output();
            engine.reset();
            juce::shutdownJuce_GUI();
        }
    }

    Napi::Value shutdown(const Napi::CallbackInfo& info)
    {
        shutdown_engine();
        return info.Env().Undefined();
    }
}

Napi::Object Init(Napi::Env env, Napi::Object exports)
{
    // JUCE necesita su MessageManager para la salida de audio. En Electron el
    // hilo principal ya procesa mensajes de Windows, así que sus avisos llegan.
    juce::initialiseJuce_GUI();
    engine = std::make_unique<api::engine>();
    env.AddCleanupHook(shutdown_engine);

    exports.Set("getVersion", Napi::Function::New(env, get_version, "getVersion"));
    exports.Set("startOutput", Napi::Function::New(env, start_output, "startOutput"));
    exports.Set("openProject", Napi::Function::New(env, open_project, "openProject"));
    exports.Set("getProject", Napi::Function::New(env, get_project, "getProject"));
    exports.Set("saveProject", Napi::Function::New(env, save_project, "saveProject"));
    exports.Set("closeProject", Napi::Function::New(env, close_project, "closeProject"));
    exports.Set("listOpenProjects", Napi::Function::New(env, list_open_projects, "listOpenProjects"));
    exports.Set("getMixPeaks", Napi::Function::New(env, get_mix_peaks, "getMixPeaks"));
    exports.Set("exportProject", Napi::Function::New(env, export_project, "exportProject"));
    exports.Set("cancelExport", Napi::Function::New(env, cancel_export, "cancelExport"));
    exports.Set("estimateExport", Napi::Function::New(env, estimate_export, "estimateExport"));
    exports.Set("executeAsync", Napi::Function::New(env, execute_async));
    exports.Set("undoAsync", Napi::Function::New(env, undo_async));
    exports.Set("redoAsync", Napi::Function::New(env, redo_async));
    exports.Set("execute", Napi::Function::New(env, execute, "execute"));
    exports.Set("undo", Napi::Function::New(env, undo, "undo"));
    exports.Set("redo", Napi::Function::New(env, redo, "redo"));
    exports.Set("importFile", Napi::Function::New(env, import_file, "importFile"));
    exports.Set("copyClip", Napi::Function::New(env, copy_clip, "copyClip"));
    exports.Set("hasCopiedClip", Napi::Function::New(env, has_copied_clip, "hasCopiedClip"));
    exports.Set("pasteClip", Napi::Function::New(env, paste_clip, "pasteClip"));
    exports.Set("getPeaks", Napi::Function::New(env, get_peaks, "getPeaks"));
    exports.Set("setActiveProject", Napi::Function::New(env, set_active_project, "setActiveProject"));
    exports.Set("play", Napi::Function::New(env, play, "play"));
    exports.Set("pause", Napi::Function::New(env, pause, "pause"));
    exports.Set("seek", Napi::Function::New(env, seek, "seek"));
    exports.Set("getTransport", Napi::Function::New(env, get_transport, "getTransport"));
    exports.Set("onTransport", Napi::Function::New(env, on_transport, "onTransport"));
    exports.Set("startRecording", Napi::Function::New(env, start_recording, "startRecording"));
    exports.Set("stopRecording", Napi::Function::New(env, stop_recording, "stopRecording"));
    exports.Set("getRecording", Napi::Function::New(env, get_recording, "getRecording"));
    exports.Set("onRecording", Napi::Function::New(env, on_recording, "onRecording"));
    exports.Set("discardTake", Napi::Function::New(env, discard_take, "discardTake"));
    exports.Set("commitTake", Napi::Function::New(env, commit_take, "commitTake"));
    exports.Set("previewFile", Napi::Function::New(env, preview_file, "previewFile"));
    exports.Set("previewTake", Napi::Function::New(env, preview_take, "previewTake"));
    exports.Set("previewPlay", Napi::Function::New(env, preview_play, "previewPlay"));
    exports.Set("previewPause", Napi::Function::New(env, preview_pause, "previewPause"));
    exports.Set("previewSeek", Napi::Function::New(env, preview_seek, "previewSeek"));
    exports.Set("previewStop", Napi::Function::New(env, preview_stop, "previewStop"));
    exports.Set("getPreview", Napi::Function::New(env, get_preview, "getPreview"));
    exports.Set("onPreview", Napi::Function::New(env, on_preview, "onPreview"));
    exports.Set("shutdown", Napi::Function::New(env, shutdown, "shutdown"));
    return exports;
}

NODE_API_MODULE(soundsgood, Init)
