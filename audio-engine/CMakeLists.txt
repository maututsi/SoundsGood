cmake_minimum_required(VERSION 3.20)

project(SoundsGoodEngine)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# --------------------------------------------------
# PortAudio
# --------------------------------------------------

include(FetchContent)

FetchContent_Declare(
    portaudio
    GIT_REPOSITORY https://github.com/PortAudio/portaudio.git
    GIT_TAG a4dbf68c51fd32734f32657db64849aac24739e7
)

FetchContent_MakeAvailable(portaudio)


# --------------------------------------------------
# Standalone executable
# --------------------------------------------------

add_executable(soundsgood-engine
    src/main.cpp
)

target_link_libraries(
    soundsgood-engine
    PRIVATE
    portaudio
)

target_include_directories(
    soundsgood-engine
    PRIVATE
    ${CMAKE_SOURCE_DIR}/../node_modules/node-addon-api
    ${CMAKE_SOURCE_DIR}/../node-headers/include/node
)

add_custom_command(TARGET soundsgood-engine POST_BUILD
    COMMAND ${CMAKE_COMMAND} 
    -E copy_if_different $<TARGET_FILE:portaudio> $<TARGET_FILE_DIR:soundsgood-engine> 
)

# --------------------------------------------------
# Node.js native addon
# --------------------------------------------------

add_library(soundsgood-addon MODULE
    src/addon.cpp
)

# target_link_libraries(
#     soundsgood-addon
#     PRIVATE
#     portaudio
# )

target_include_directories(
    soundsgood-addon
    PRIVATE
    ${CMAKE_SOURCE_DIR}/../node_modules/node-addon-api
    ${CMAKE_SOURCE_DIR}/../node-headers/include/node
)

target_link_libraries(
    soundsgood-addon
    PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/lib/libnode-napi.a
)

set_target_properties(soundsgood-addon PROPERTIES
    PREFIX ""
    SUFFIX ".node"
)

add_custom_command(TARGET soundsgood-addon POST_BUILD
    COMMAND ${CMAKE_COMMAND} 
    -E copy_if_different $<TARGET_FILE:portaudio> $<TARGET_FILE_DIR:soundsgood-addon> 
)