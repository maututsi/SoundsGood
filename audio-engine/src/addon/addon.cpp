// Bindings de N-API. Este archivo solo traduce entre JS y la capa api/;
// la lógica del motor no va aquí.

#include <napi.h>

#include "api/engine_api.h"

namespace
{
    Napi::Value get_version(const Napi::CallbackInfo& info)
    {
        Napi::Env env = info.Env();
        const auto version = soundsgood::api::get_version();

        Napi::Object result = Napi::Object::New(env);
        result.Set("engine", version.engine);
        result.Set("juce", version.juce);
        return result;
    }
}

Napi::Object Init(Napi::Env env, Napi::Object exports)
{
    exports.Set("getVersion", Napi::Function::New(env, get_version, "getVersion"));
    return exports;
}

NODE_API_MODULE(soundsgood, Init)
