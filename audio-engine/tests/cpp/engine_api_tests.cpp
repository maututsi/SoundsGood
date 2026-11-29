#include <catch2/catch_test_macros.hpp>

#include <juce_core/juce_core.h>

#include "api/engine_api.h"

using soundsgood::api::get_version;

TEST_CASE("get_version reporta la versión del motor definida en CMake", "[api]")
{
    REQUIRE(get_version().engine == SOUNDSGOOD_EXPECTED_VERSION);
}

TEST_CASE("get_version reporta la versión de JUCE con la que se compiló", "[api]")
{
    const std::string expected = "JUCE v" + std::to_string(JUCE_MAJOR_VERSION) + "."
                                 + std::to_string(JUCE_MINOR_VERSION) + "."
                                 + std::to_string(JUCE_BUILDNUMBER);

    REQUIRE(get_version().juce == expected);
}
