#include <catch2/catch_test_macros.hpp>

#include <atomic>
#include <thread>

#include "audio/playback/graph_exchange.h"

using soundsgood::audio::graph_exchange;

namespace
{
    struct tracked
    {
        explicit tracked(int v, std::atomic<int>& alive_counter) : value(v), alive(alive_counter) { ++alive; }
        ~tracked() { --alive; }
        int value;
        std::atomic<int>& alive;
    };
}

TEST_CASE("Antes de publicar, el hilo de audio no recibe nada", "[exchange]")
{
    graph_exchange<int> exchange;
    REQUIRE(exchange.acquire() == nullptr);
}

TEST_CASE("El hilo de audio recibe lo último que se publicó", "[exchange]")
{
    graph_exchange<int> exchange;
    exchange.publish(std::make_shared<const int>(1));
    exchange.publish(std::make_shared<const int>(2));
    REQUIRE(*exchange.acquire() == 2);
}

TEST_CASE("Un objeto viejo no se libera mientras el hilo de audio lo usa", "[exchange]")
{
    std::atomic<int> alive{0};
    graph_exchange<tracked> exchange;

    exchange.publish(std::make_shared<const tracked>(1, alive));
    const tracked* in_use = exchange.acquire(); // el hilo de audio toma el 1

    exchange.publish(std::make_shared<const tracked>(2, alive));
    REQUIRE(alive == 2); // el 1 sigue vivo: el hilo de audio lo está usando
    REQUIRE(in_use->value == 1);
    REQUIRE(exchange.retired_count() == 1);

    REQUIRE(exchange.acquire()->value == 2); // siguiente bloque: toma el 2
    exchange.collect();
    REQUIRE(alive == 1);
    REQUIRE(exchange.retired_count() == 0);
}

TEST_CASE("Con publicaciones y lecturas simultáneas nunca se lee memoria liberada", "[exchange]")
{
    std::atomic<int> alive{0};
    std::atomic<bool> running{true};
    std::atomic<long long> reads{0};
    std::atomic<bool> corrupted{false};
    graph_exchange<tracked> exchange;
    exchange.publish(std::make_shared<const tracked>(0, alive));

    std::thread audio([&] {
        while (running.load())
        {
            const tracked* current = exchange.acquire();
            // Si el objeto se hubiera liberado, value tendría basura o el programa fallaría.
            // (Los REQUIRE de Catch2 no son seguros fuera del hilo principal.)
            if (current == nullptr || current->value < 0)
                corrupted = true;
            ++reads;
        }
        exchange.release();
    });

    // Espera a que el hilo de audio esté leyendo para que las publicaciones de verdad se crucen.
    while (reads.load() == 0)
        std::this_thread::yield();

    for (int i = 1; i <= 20000; ++i)
        exchange.publish(std::make_shared<const tracked>(i, alive));

    running = false;
    audio.join();
    exchange.collect();

    REQUIRE_FALSE(corrupted);
    REQUIRE(reads > 0);
    REQUIRE(alive == 1); // solo queda el último publicado
}
