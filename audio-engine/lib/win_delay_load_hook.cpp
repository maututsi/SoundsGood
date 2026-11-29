// Permite cargar el addon desde cualquier ejecutable que exporte N-API,
// no solo desde node.exe.
//
// node-napi.lib (generada a partir de node-napi.def) hace que el addon importe
// las funciones de N-API desde "node.exe". En Electron el proceso se llama
// electron.exe (o el nombre de la app empaquetada), así que Windows no
// encontraría ese módulo y el addon fallaría al cargar.
//
// Con /DELAYLOAD:node.exe la carga de "node.exe" se pospone hasta el primer uso
// y pasa por este hook, que regresa el módulo del proceso actual. Tanto Node
// como Electron exportan N-API desde su propio ejecutable.
//
// Es el mismo mecanismo que usa node-gyp (src/win_delay_load_hook.cc).

#ifdef _MSC_VER

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif

#include <windows.h>
#include <delayimp.h>
#include <string.h>

static FARPROC WINAPI load_exe_hook(unsigned int event, DelayLoadInfo* info)
{
    if (event != dliNotePreLoadLibrary)
        return nullptr;

    if (_stricmp(info->szDll, "node.exe") != 0)
        return nullptr;

    return reinterpret_cast<FARPROC>(GetModuleHandle(nullptr));
}

extern "C" const PfnDliHook __pfnDliNotifyHook2 = load_exe_hook;

#endif
