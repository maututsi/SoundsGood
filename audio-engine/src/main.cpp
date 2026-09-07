#include <iostream>
#include <string>
#include <portaudio.h>

int main()
{
    PaError error = Pa_Initialize();

    if (error != paNoError)
    {
        std::cerr << Pa_GetErrorText(error) << '\n';
        return 1;
    }

    std::string version = Pa_GetVersionText();
    
    std::cout << version << " inicializado correctamente!" << std::endl;

    Pa_Terminate();
}