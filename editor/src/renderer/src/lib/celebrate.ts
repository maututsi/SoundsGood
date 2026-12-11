// Efectos del botón "Exportar ahora", los mismos del anuncio web: al presionar,
// una onda de color desde el puntero y un estallido de chispas; al terminar de
// exportar, un anillo y chispas desde el centro del botón.
//
// Las chispas y el anillo van en <body> con estilos en línea y la Web Animations
// API, y se quitan solos al terminar. Con "reducir movimiento" no se dibuja nada.

const SPARK_COLORS = ['#ffb3de', '#c7b5ff', '#9fdfff', '#a8e7ea', '#bfeedd', '#fee09c', '#17151f']

/** Si se pueden dibujar los efectos (hay animaciones y no se pidió reducir movimiento). */
export function motionAllowed(): boolean {
  if (typeof Element.prototype.animate !== 'function') return false
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function layer(styles: Partial<CSSStyleDeclaration>): HTMLSpanElement {
  const element = document.createElement('span')
  element.setAttribute('aria-hidden', 'true')
  Object.assign(element.style, {
    position: 'fixed',
    pointerEvents: 'none',
    borderRadius: '50%',
    ...styles
  })
  document.body.appendChild(element)
  return element
}

/** Anillo de colores y chispas que salen de (x, y), en coordenadas de la ventana. */
export function burst(x: number, y: number, count = 14, spread = 90): void {
  if (!motionAllowed()) return

  const size = spread * 1.6
  const ring = 'conic-gradient(from 0deg, #ffb3de, #c7b5ff, #9fdfff, #bfeedd, #fee09c, #ffb3de)'
  const shock = layer({
    left: `${x}px`,
    top: `${y}px`,
    width: `${size}px`,
    height: `${size}px`,
    zIndex: '9990',
    border: '2px solid transparent',
    background: `${ring} border-box`,
    // Solo el borde: el relleno se resta del todo.
    mask: 'linear-gradient(#000 0 0) padding-box, linear-gradient(#000 0 0)',
    maskComposite: 'exclude',
    transform: 'translate(-50%, -50%) scale(0.2)'
  })
  shock.animate(
    [
      { transform: 'translate(-50%, -50%) scale(0.2)', opacity: 1 },
      { opacity: 1, offset: 0.6 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 }
    ],
    { duration: 700, easing: 'cubic-bezier(.15, .7, .3, 1)', fill: 'forwards' }
  ).onfinish = () => shock.remove()

  for (let i = 0; i < count; i++) {
    const color = SPARK_COLORS[i % SPARK_COLORS.length]
    const diameter = 4 + Math.random() * 6
    const spark = layer({
      left: `${x}px`,
      top: `${y}px`,
      width: `${diameter}px`,
      height: `${diameter}px`,
      zIndex: '9991',
      background: color,
      boxShadow: `0 0 8px ${color}`,
      transform: 'translate(-50%, -50%)'
    })
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5
    const distance = spread * (0.45 + Math.random() * 0.65)
    const dx = Math.cos(angle) * distance
    const dy = Math.sin(angle) * distance
    spark.animate(
      [
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        {
          transform: `translate(calc(-50% + ${dx * 0.8}px), calc(-50% + ${dy * 0.8}px)) scale(1.2)`,
          opacity: 1,
          offset: 0.55
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 18}px)) scale(0)`,
          opacity: 0
        }
      ],
      {
        duration: 650 + Math.random() * 350,
        easing: 'cubic-bezier(.1, .8, .3, 1)',
        fill: 'forwards'
      }
    ).onfinish = () => spark.remove()
  }
}

/** Onda de color dentro de `element` (que recorta), centrada en el puntero. */
export function ripple(element: HTMLElement, clientX: number, clientY: number): void {
  if (!motionAllowed()) return
  const rect = element.getBoundingClientRect()
  const size = Math.max(rect.width, rect.height) * 2.6
  const wave = document.createElement('span')
  wave.setAttribute('aria-hidden', 'true')
  Object.assign(wave.style, {
    position: 'absolute',
    left: `${clientX - rect.left}px`,
    top: `${clientY - rect.top}px`,
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    pointerEvents: 'none',
    mixBlendMode: 'screen',
    background:
      'radial-gradient(circle, rgba(255, 255, 255, .95) 0%, rgba(199, 181, 255, .7) 30%, rgba(159, 223, 255, .5) 55%, rgba(255, 179, 222, 0) 72%)'
  })
  element.appendChild(wave)
  wave.animate(
    [
      { transform: 'translate(-50%, -50%) scale(0)', opacity: 1 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 }
    ],
    { duration: 800, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' }
  ).onfinish = () => wave.remove()
}
