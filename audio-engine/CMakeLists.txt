cmake_minimum_required(VERSION 3.20)

project(SoundsGoodEngine)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(soundsgood-engine
    src/main.cpp
)

include(FetchContent)

FetchContent_Declare(
    portaudio
    GIT_REPOSITORY https://github.com/PortAudio/portaudio.git
    GIT_TAG a4dbf68c51fd32734f32657db64849aac24739e7
)

FetchContent_MakeAvailable(portaudio)

target_link_libraries(
    soundsgood-engine
    PRIVATE
    portaudio
)

add_custom_command(TARGET soundsgood-engine POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different
    $<TARGET_FILE:portaudio>
    $<TARGET_FILE_DIR:soundsgood-engine>
)