#include "project_serializer.h"

#include <cmath>
#include <limits>

#include <juce_core/juce_core.h>

namespace soundsgood::core
{
    namespace
    {
        constexpr const char* format_name = "soundsgood-project";

        juce::var text(const std::string& value)
        {
            return juce::String::fromUTF8(value.c_str());
        }

        juce::var integer(std::int64_t value)
        {
            return static_cast<juce::int64>(value);
        }

        [[noreturn]] void fail(const std::string& detail)
        {
            throw serialization_error("El archivo project.json está dañado: " + detail + ".");
        }

        const juce::var& field(const juce::var& object, const char* name, const std::string& where)
        {
            const auto* dynamic = object.getDynamicObject();
            if (dynamic == nullptr)
                fail(where + " no es un objeto");
            if (!dynamic->hasProperty(name))
                fail("falta \"" + std::string(name) + "\" en " + where);
            return dynamic->getProperty(name);
        }

        std::string read_text(const juce::var& object, const char* name, const std::string& where)
        {
            const auto& value = field(object, name, where);
            if (!value.isString())
                fail("\"" + std::string(name) + "\" en " + where + " debe ser texto");
            return value.toString().toStdString();
        }

        std::int64_t read_integer(const juce::var& object, const char* name, const std::string& where)
        {
            const auto& value = field(object, name, where);
            if (value.isInt() || value.isInt64())
                return static_cast<std::int64_t>(value);
            if (value.isDouble())
            {
                const double number = value;
                if (std::isfinite(number) && std::floor(number) == number
                    && std::abs(number) < 9007199254740992.0)
                    return static_cast<std::int64_t>(number);
            }
            fail("\"" + std::string(name) + "\" en " + where + " debe ser un número entero");
        }

        bool read_bool(const juce::var& object, const char* name, const std::string& where)
        {
            const auto& value = field(object, name, where);
            if (!value.isBool())
                fail("\"" + std::string(name) + "\" en " + where + " debe ser true o false");
            return value;
        }

        const juce::Array<juce::var>& read_array(const juce::var& object, const char* name, const std::string& where)
        {
            const auto& value = field(object, name, where);
            if (!value.isArray())
                fail("\"" + std::string(name) + "\" en " + where + " debe ser una lista");
            return *value.getArray();
        }
    }

    std::string to_json(const project& value)
    {
        auto root = std::make_unique<juce::DynamicObject>();
        root->setProperty("format", format_name);
        root->setProperty("version", project_format_version);
        root->setProperty("sampleRate", project_sample_rate);
        root->setProperty("nextId", integer(static_cast<std::int64_t>(value.id_counter())));

        juce::Array<juce::var> sources;
        for (const auto& source : value.sources())
        {
            auto item = std::make_unique<juce::DynamicObject>();
            item->setProperty("id", text(source.id));
            item->setProperty("file", text(source.file_name));
            item->setProperty("length", integer(source.length));
            item->setProperty("channels", source.channels);
            sources.add(juce::var(item.release()));
        }
        root->setProperty("sources", sources);

        juce::Array<juce::var> tracks;
        for (const auto& t : value.tracks())
        {
            auto item = std::make_unique<juce::DynamicObject>();
            item->setProperty("id", text(t.id));
            item->setProperty("name", text(t.name));
            item->setProperty("muted", t.muted);

            juce::Array<juce::var> clips;
            for (const auto& c : t.clips)
            {
                auto clip_item = std::make_unique<juce::DynamicObject>();
                clip_item->setProperty("id", text(c.id));
                clip_item->setProperty("source", text(c.source_id));
                clip_item->setProperty("timelineStart", integer(c.timeline_start));
                clip_item->setProperty("sourceStart", integer(c.source_start));
                clip_item->setProperty("sourceEnd", integer(c.source_end));
                clip_item->setProperty("gainDb", c.gain_db);
                clip_item->setProperty("speed", c.speed);
                clip_item->setProperty("speedStart", c.speed_start);
                clip_item->setProperty("speedEnd", c.speed_end);
                clip_item->setProperty("echo", c.echo);
                clip_item->setProperty("reverb", c.reverb);
                clip_item->setProperty("effectOffset", integer(c.effect_offset));
                clip_item->setProperty("effectLength", integer(c.effect_length));
                clip_item->setProperty("fadeIn", integer(c.fade_in));
                clip_item->setProperty("fadeOut", integer(c.fade_out));
                clip_item->setProperty("smoothFades", c.smooth_fades);
                clip_item->setProperty("envelopeOffset", integer(c.envelope_offset));
                clip_item->setProperty("envelopeLength", integer(c.envelope_length));
                clips.add(juce::var(clip_item.release()));
            }
            item->setProperty("clips", clips);
            tracks.add(juce::var(item.release()));
        }
        root->setProperty("tracks", tracks);

        return juce::JSON::toString(juce::var(root.release())).toStdString();
    }

    project from_json(const std::string& project_id, const std::string& text_value)
    {
        juce::var root;
        const auto parsed = juce::JSON::parse(juce::String::fromUTF8(text_value.c_str()), root);
        if (parsed.failed())
            fail("no es JSON válido (" + parsed.getErrorMessage().toStdString() + ")");
        if (root.getDynamicObject() == nullptr)
            fail("el contenido no es un objeto");

        if (read_text(root, "format", "el archivo") != format_name)
            fail("no es un proyecto de Sounds Good");
        const auto version = read_integer(root, "version", "el archivo");
        if (version > project_format_version)
            throw serialization_error("El proyecto se guardó con una versión más nueva de Sounds Good (formato "
                                      + std::to_string(version) + "). Actualiza la app para abrirlo.");
        if (version < 1)
            fail("la versión " + std::to_string(version) + " no existe");
        if (read_integer(root, "sampleRate", "el archivo") != project_sample_rate)
            fail("la frecuencia de muestreo debe ser " + std::to_string(project_sample_rate));

        const auto next_id = read_integer(root, "nextId", "el archivo");
        if (next_id < 0)
            fail("\"nextId\" no puede ser negativo");

        std::vector<source_info> sources;
        for (const auto& item : read_array(root, "sources", "el archivo"))
        {
            const std::string where = "una fuente";
            const auto channels = read_integer(item, "channels", where);
            if (channels < 1 || channels > 2)
                fail("una fuente tiene " + std::to_string(channels) + " canales");
            sources.push_back({read_text(item, "id", where), read_text(item, "file", where),
                               read_integer(item, "length", where), static_cast<int>(channels)});
        }

        std::vector<track> tracks;
        for (const auto& item : read_array(root, "tracks", "el archivo"))
        {
            const std::string where = "una pista";
            track t{read_text(item, "id", where), read_text(item, "name", where), read_bool(item, "muted", where), {}};
            for (const auto& clip_item : read_array(item, "clips", "la pista " + t.id))
            {
                const std::string clip_where = "un clip de la pista " + t.id;
                t.clips.push_back({read_text(clip_item, "id", clip_where), read_text(clip_item, "source", clip_where),
                                   read_integer(clip_item, "timelineStart", clip_where),
                                   read_integer(clip_item, "sourceStart", clip_where),
                                   read_integer(clip_item, "sourceEnd", clip_where)});
                if (version >= 2)
                {
                    auto& c = t.clips.back();
                    const auto& gain = field(clip_item, "gainDb", clip_where);
                    if (!gain.isDouble() && !gain.isInt() && !gain.isInt64()) fail("gainDb debe ser numérico");
                    c.gain_db = static_cast<double>(gain);
                    for (const auto* name : {"echo", "reverb", "speed", "speedStart", "speedEnd"})
                    {
                        const auto& amount = field(clip_item, name, clip_where);
                        if (!amount.isDouble() && !amount.isInt() && !amount.isInt64()) fail("efecto debe ser numérico");
                    }
                    c.speed = static_cast<double>(field(clip_item, "speed", clip_where));
                    c.speed_start = static_cast<double>(field(clip_item, "speedStart", clip_where));
                    c.speed_end = static_cast<double>(field(clip_item, "speedEnd", clip_where));
                    c.echo = static_cast<double>(field(clip_item, "echo", clip_where));
                    c.reverb = static_cast<double>(field(clip_item, "reverb", clip_where));
                    c.effect_offset = read_integer(clip_item, "effectOffset", clip_where);
                    c.effect_length = read_integer(clip_item, "effectLength", clip_where);
                    c.fade_in = read_integer(clip_item, "fadeIn", clip_where);
                    c.fade_out = read_integer(clip_item, "fadeOut", clip_where);
                    c.smooth_fades = read_bool(clip_item, "smoothFades", clip_where);
                    c.envelope_offset = read_integer(clip_item, "envelopeOffset", clip_where);
                    c.envelope_length = read_integer(clip_item, "envelopeLength", clip_where);
                }
            }
            tracks.push_back(std::move(t));
        }

        try
        {
            return project::restore(project_id, std::move(sources), std::move(tracks),
                                    static_cast<std::uint64_t>(next_id));
        }
        catch (const std::invalid_argument& error)
        {
            fail(error.what());
        }
    }
}
