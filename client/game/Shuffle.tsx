import { useLayoutEffect, useRef } from 'react'
import { CardImage } from '../art'
import { skipMotion } from '../motionPreference'
import { tableMarks } from '../scene/layout'
import { SHUFFLE_MS } from './timing'

// Ease both position and velocity at the ends of each gesture.
function smooth(t: number) {
  const u = Math.min(1, Math.max(0, t))
  return u * u * (3 - 2 * u)
}

const compact = (value: number) => Math.round(value * 1000) / 1000

export function Shuffle({ stock }: { stock: number }) {
  const ref = useRef<HTMLDivElement>(null!)
  const count = Math.min(12, stock)
  useLayoutEffect(() => {
    if (!count || skipMotion()) return
    const layer = ref.current
    const { deck, center, cardWidth: size } = tableMarks(layer.clientWidth, layer.clientHeight, stock)
    const rx = Math.min(layer.clientWidth * 0.316, size * 1.82) * Math.min(1, 0.43 + count * 0.105)
    const ry = rx * 0.414
    const lift = size * 0.59
    const ring = layer.querySelector<HTMLElement>('.shuffle-halo')!
    ring.style.width = rx * 2 + 'px'
    ring.style.left = center.x + 'px'
    ring.style.top = deck.y - lift + 'px'

    // Each card rises from the same stack. The front of the orbit is lower,
    // larger and closer to the viewer. An alternating return order weaves
    // the two halves of the deck together without turning any card face up.
    const animations: Animation[] = []
    layer.querySelectorAll('span').forEach((card, i) => {
      const rank = i / Math.max(count - 1, 1)
      const order = Math.floor(i / 2) + (i % 2) * Math.ceil(count / 2)
      const start = rank * 0.13
      const end = count === 1 ? 1 : 0.855 + (order / (count - 1)) * 0.145
      const timing = {
        duration: (end - start) * SHUFFLE_MS,
        delay: start * SHUFFLE_MS,
        fill: 'both',
      } as const
      const tilt: Keyframe[] = []
      // Sample only the moving arc. The compositor interpolates at display
      // refresh rate, and the shallower tilt needs half as many samples.
      const path = Array.from({ length: 37 }, (_, frame) => {
        const u = frame / 36
        const t = start + (end - start) * u
        const open = smooth(u / 0.35) * smooth((1 - u) / 0.35)
        const rise = smooth(u / 0.255) * smooth((1 - u) / 0.305)
        const a = Math.PI * 2 * (i / count + smooth(t) * 0.99 + 0.43)
        const side = Math.cos(a)
        const depth = Math.sin(a)
        const x = deck.x + open * (center.x - deck.x + rx * side)
        const y = deck.y - lift * rise + open * ry * (depth - side * 0.22)
        const z = open * size * depth * 1.9 + (1 - open) * (count - i) * 0.56
        const roll = 3 + open * (side * 28 - depth * 7)
        const scale = (size / 100) * (1 + open * (depth * 0.157 - 0.265))
        // Tilt the artwork inside a flat layer. Neighbours keep a clean
        // silhouette instead of cutting through one another as they turn.
        if (frame % 2 === 0) {
          const pitch = compact(46 - rise * 24 - open * depth * 11)
          const yaw = compact(open * (side * 37 + Math.sin(a * 2) * 11))
          tilt.push({ transform: `perspective(720px) rotateX(${pitch}deg) rotateY(${yaw}deg)` })
        }
        return {
          transform: `translate3d(${compact(x)}px,${compact(y)}px,${compact(z)}px) rotateZ(${compact(roll)}deg) scale(${compact(scale)})`,
          opacity: smooth(u / 0.04) * smooth((1 - u) / 0.055),
        }
      })
      animations.push(card.animate(path, timing), card.firstElementChild!.animate(tilt, timing))
    })
    return () => animations.forEach((animation) => animation.cancel())
  }, [count, stock])
  return (
    <div className="shuffle-show" ref={ref}>
      <div className="shuffle-halo" aria-hidden="true">
        <svg viewBox="-100 -100 200 200">
          <circle r="100" pathLength="100" />
          <circle r="110" pathLength="100" />
          <circle r="86" pathLength="100" />
        </svg>
      </div>
      {Array.from({ length: count }, (_, i) => (
        <span key={i}>
          <i style={{ animationDelay: 237 + i * 56 + 'ms' }}>
            <CardImage id="back" />
          </i>
        </span>
      ))}
    </div>
  )
}
