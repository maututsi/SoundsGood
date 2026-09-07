#include <napi.h>

Napi::Object Init(Napi::Env env, Napi::Object exports)
{
    exports.Set(
        "hello",
        Napi::Function::New(env, [](const Napi::CallbackInfo& info) {
            return Napi::String::New(info.Env(), "Hello from C++!");
        })
    );

    return exports;
}

NODE_API_MODULE(soundsgood, Init)