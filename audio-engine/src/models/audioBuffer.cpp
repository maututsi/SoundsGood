#include <vector>

class audio_buffer
{
    private:

    int _sample_rate;
    int _channels;
    std::vector<float> _samples;

    public:

    audio_buffer(std::vector<float> samples, int channels, int sample_rate = 44100)
    {
        _samples = std::vector<float>(samples);
        _sample_rate = sample_rate;
        _channels = channels;
    }

    int get_sample_rate() { return _sample_rate; }
    int get_channel_count() { return _channels; }
    std::vector<float> samples() { return _samples; }
};