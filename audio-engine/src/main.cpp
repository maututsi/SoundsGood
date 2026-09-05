#include <iostream>
#include <portaudio.h>

int main()
{
    PaError error = Pa_Initialize();

    if (error != paNoError)
    {
        std::cerr << Pa_GetErrorText(error) << '\n';
        return 1;
    }

    std::cout << "PortAudio inicializado!\n";

    Pa_Terminate();
}