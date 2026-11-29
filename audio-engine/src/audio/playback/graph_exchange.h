#pragma once

#include <algorithm>
#include <atomic>
#include <memory>
#include <vector>

namespace soundsgood::audio
{
    /**
     * Pasa objetos inmutables del hilo principal al hilo de audio sin locks y
     * sin que el hilo de audio libere memoria nunca.
     *
     * - El hilo principal publica con publish(). Los objetos viejos se guardan
     *   en una lista y se liberan (en el hilo principal) cuando el hilo de audio
     *   ya no los está usando.
     * - El hilo de audio toma el último con acquire() al empezar cada bloque.
     *   Marca el puntero que va a usar ("hazard pointer") y vuelve a verificar
     *   que siga siendo el último, así nunca usa uno que ya se liberó.
     *
     * Solo admite un hilo de audio (un solo lector).
     */
    template <typename T>
    class graph_exchange
    {
    public:
        graph_exchange() = default;
        graph_exchange(const graph_exchange&) = delete;
        graph_exchange& operator=(const graph_exchange&) = delete;

        /** Hilo principal. */
        void publish(std::shared_ptr<const T> next)
        {
            if (current_)
                retired_.push_back(std::move(current_));
            current_ = std::move(next);
            latest_.store(current_.get());
            collect();
        }

        /** Hilo principal: libera lo que el hilo de audio ya soltó. */
        void collect()
        {
            const T* used = in_use_.load();
            retired_.erase(std::remove_if(retired_.begin(), retired_.end(),
                                          [used](const std::shared_ptr<const T>& item) { return item.get() != used; }),
                           retired_.end());
        }

        /** Hilo principal: objetos viejos que todavía no se pueden liberar (para pruebas). */
        size_t retired_count() const { return retired_.size(); }

        /** Hilo de audio. Puede regresar nullptr si nunca se publicó nada. */
        const T* acquire() noexcept
        {
            const T* candidate = nullptr;
            do
            {
                candidate = latest_.load();
                in_use_.store(candidate);
            } while (candidate != latest_.load());
            return candidate;
        }

        /** Hilo de audio: deja de usar el objeto (p. ej. al detener el dispositivo). */
        void release() noexcept { in_use_.store(nullptr); }

    private:
        std::atomic<const T*> latest_{nullptr};
        std::atomic<const T*> in_use_{nullptr};

        // Solo los toca el hilo principal.
        std::shared_ptr<const T> current_;
        std::vector<std::shared_ptr<const T>> retired_;
    };
}
