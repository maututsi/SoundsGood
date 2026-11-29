// Bindings de N-API. Este archivo solo traduce entre JS y la capa api/;
// la lógica del motor no va aquí.
//
// Hilos:
// - Todas las funciones exportadas corren en el hilo principal de Node.
// - importFile y getPeaks hacen el trabajo pesado en hilos de libuv (AsyncWorker)
//   y regresan una Promise.
// - Un hilo "notificador" lee el estado del transporte (solo atómicos) unas
//   30 veces por segundo y lo manda a JS con una ThreadSafeFunction.

#include <napi.h>

#include <atomic>
#include <cmath>
#include <chrono>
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

    // ---------------------------------------------------------------------
    // Notificaciones del transporte
    // ---------------------------------------------------------------------

    class transport_notifier
    {
    public:
        void start(Napi::Env env, Napi::Function callback)
        {
            stop();
            tsfn_ = Napi::ThreadSafeFunction::New(env, callback, "soundsgood-transport", 0, 1);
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
            api::transport_state last;
            bool first = true;
            while (running_.load())
            {
                const auto state = engine->playback_snapshot();
                const bool changed = first || state.playing != last.playing || state.position != last.position
                                     || state.length != last.length;
                if (changed)
                {
                    auto* data = new api::transport_state(state);
                    const napi_status status = tsfn_.NonBlockingCall(
                        data, [](Napi::Env env, Napi::Function callback, api::transport_state* value) {
                            std::unique_ptr<api::transport_state> owned(value);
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

        Napi::ThreadSafeFunction tsfn_;
        std::thread thread_;
        std::atomic<bool> running_{false};
    };

    transport_notifier notifier;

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
            return to_js(info.Env(), require_engine(info.Env()).open_project(id, folder));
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

    void shutdown_engine()
    {
        notifier.stop();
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
    exports.Set("execute", Napi::Function::New(env, execute, "execute"));
    exports.Set("undo", Napi::Function::New(env, undo, "undo"));
    exports.Set("redo", Napi::Function::New(env, redo, "redo"));
    exports.Set("importFile", Napi::Function::New(env, import_file, "importFile"));
    exports.Set("getPeaks", Napi::Function::New(env, get_peaks, "getPeaks"));
    exports.Set("setActiveProject", Napi::Function::New(env, set_active_project, "setActiveProject"));
    exports.Set("play", Napi::Function::New(env, play, "play"));
    exports.Set("pause", Napi::Function::New(env, pause, "pause"));
    exports.Set("seek", Napi::Function::New(env, seek, "seek"));
    exports.Set("getTransport", Napi::Function::New(env, get_transport, "getTransport"));
    exports.Set("onTransport", Napi::Function::New(env, on_transport, "onTransport"));
    exports.Set("shutdown", Napi::Function::New(env, shutdown, "shutdown"));
    return exports;
}

NODE_API_MODULE(soundsgood, Init)
