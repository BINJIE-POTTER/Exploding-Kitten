import { useLayoutEffect, useRef } from 'react'
import type { InHand } from '../../shared/cards'
import { CardImage } from '../art'
import { skipMotion } from '../motionPreference'
import { CardLight } from './CardLight'
import { tableMarks } from '../scene/layout'
import type { Slot } from './select'
import { DRAW_MS, TAKE_MS } from './timing'

type Point = { x: number; y: number }
type CardPosition = Point & { width: number }
export type FlightSource = { kind: 'draw'; stock: number } | { kind: 'taken'; preview?: CardPosition }
export type Departure = { face: InHand; revision: number }
export type Arrival = Departure & { source?: FlightSource }

export function pose(p: Point, width: number, z: number, x = 0, y = 0) {
  return [
    `translate(${p.x}px, ${p.y}px) perspective(690px)`,
    `rotateZ(${z}deg) rotateX(${x}deg) rotateY(${y}deg) scale(${width / 100})`,
  ].join(' ')
}

export function cardPosition(card: Element, board: Element): CardPosition {
  const box = card.getBoundingClientRect()
  const root = board.getBoundingClientRect()
  return {
    x: box.left + box.width / 2 - root.left,
    y: box.top + box.height / 2 - root.top,
    width: box.width,
  }
}

// Keep the new card in its actual hand slot for the entire journey. The
// slot owns the stacking order and neighbouring cards occlude it naturally.
export function HandFlight({
  face,
  source,
  revision,
  onLand,
}: {
  face: InHand
  source: FlightSource
  revision: number
  onLand: () => void
}) {
  const ref = useRef<HTMLSpanElement>(null!)
  // Each accepted move gets its own keyed flight, independent of UI refreshes.
  useLayoutEffect(() => {
    if (skipMotion()) {
      onLand()
      return
    }
    const el = ref.current
    const board = el.closest('main')!
    const tile = el.closest<HTMLElement>('.tile')!
    const target = cardPosition(tile, board)
    const angle = parseFloat(getComputedStyle(tile).getPropertyValue('--angle'))
    const w = board.clientWidth
    const h = board.clientHeight
    const { deck, center, cat, cardWidth } = tableMarks(
      w,
      h,
      source.kind === 'draw' ? source.stock + 1 : undefined,
    )
    // The inverse rotation in CSS lets these offsets follow the table axes.
    const relative = (p: Point) => ({ x: p.x - target.x, y: p.y - target.y })
    const trail: Keyframe[] = []
    const draw = source.kind === 'draw'
    if (draw) {
      const lift = { x: deck.x + cardWidth * 0.17, y: deck.y - cardWidth * 0.36 }
      const reveal = { x: center.x, y: center.y + cardWidth * 0.45 }
      const size = Math.min(w * 0.29, h * 0.16, 144)
      trail.push(
        { transform: pose(relative(deck), cardWidth, 3, 46, 180) },
        { offset: 0.16, transform: pose(relative(lift), cardWidth * 1.07, -6, 24, 150) },
        { offset: 0.46, transform: pose(relative(reveal), size, -3), easing: 'ease-in-out' },
      )
    } else {
      // A blind pick continues the back already on the table. A successful
      // named request instead pulls a card out of the dealer's fan.
      const start = source.preview ?? { ...cat, width: cat.scale * 0.39 }
      const size = Math.min(w * 0.321, h * 0.185, 154)
      const show = relative({ x: w / 2, y: h * 0.356 })
      trail.push(
        {
          transform: pose(relative(start), start.width, 0, 0, 180),
          easing: 'ease-in-out',
        },
        { offset: 0.275, transform: pose(show, size, -3), easing: 'ease-out' },
        { offset: 0.63, transform: pose(show, size * 0.99, -1), easing: 'cubic-bezier(.52,.02,.22,1)' },
      )
    }
    trail.push({
      transform: pose({ x: 0, y: 0 }, parseFloat(getComputedStyle(tile).width), angle),
    })
    const timing = { duration: draw ? DRAW_MS : TAKE_MS, fill: 'forwards' } as const
    const flight = el.animate(trail, timing)
    // As the card leaves the lamp, match the light in its real slot.
    // Shading only the face keeps the two sides independently visible.
    const dim = { offset: draw ? 0.61 : 0.73, easing: 'ease-in-out' }
    const shadow = el
      .querySelector('.flight-shadow')!
      .animate([{ ...dim, opacity: 0 }, { opacity: 1 }], timing)
    flight.onfinish = onLand
    return () => {
      flight.onfinish = null
      flight.cancel()
      shadow.cancel()
    }
  }, [])
  return (
    <span className="draw-flight" data-flight={revision} ref={ref} aria-hidden="true">
      <CardImage id={face} small />
      <span className="flight-shadow">
        <CardLight face={face} />
      </span>
      <CardImage id="back" className="back" />
    </span>
  )
}

// The other player sees the card leave its old slot face up. It turns
// away only as it returns to the dealer's hand.
export function TakenAway({
  face,
  slot,
  revision,
  index,
}: {
  face: InHand
  slot: Slot
  revision: number
  index: number
}) {
  const ref = useRef<HTMLDivElement>(null!)
  useLayoutEffect(() => {
    if (skipMotion()) return
    const el = ref.current
    const board = el.closest('main')!
    const rack = el.parentElement!
    const area = rack.getBoundingClientRect()
    const origin = board.getBoundingClientRect()
    const w = board.clientWidth
    const h = board.clientHeight
    const { cat } = tableMarks(w, h)
    const local = (x: number, y: number) => ({
      x: x + origin.left - area.left,
      y: y + origin.top - area.top,
    })
    const size = Math.min(w * 0.31, h * 0.168, 148)
    const show = local(w / 2, Math.min(h * 0.346, h * 0.49 - size * 0.82 - 23))
    const flight = el.animate(
      [
        {
          transform: pose(slot, slot.width, slot.angle),
          visibility: 'visible',
          easing: 'ease-in',
        },
        {
          offset: 0.12,
          transform: pose(
            { x: slot.x, y: slot.y - slot.width * 0.3 },
            slot.width * 1.05,
            slot.angle * 0.78,
          ),
          easing: 'cubic-bezier(.36,.16,.17,1)',
        },
        { offset: 0.39, transform: pose(show, size, 3) },
        { offset: 0.7, transform: pose(show, size * 0.99, 1), easing: 'ease-in-out' },
        { transform: pose(local(cat.x, cat.y), cat.scale * 0.365, -5, 0, 180), visibility: 'hidden' },
      ],
      { duration: TAKE_MS, fill: 'forwards' },
    )
    // Leave the dim hand in its original stacking order. Only the face
    // brightens as it clears its neighbours and reaches the table lamp.
    const timing = { duration: TAKE_MS, fill: 'forwards' } as const
    const lift = el.animate(
      [{ zIndex: index, easing: 'steps(1, end)' }, { offset: 0.12, zIndex: 72 }, { zIndex: 72 }],
      timing,
    )
    const faceLight = el
      .querySelector('.flight-shadow')!
      .animate([{ opacity: 1 }, { offset: 0.34, opacity: 0 }, { opacity: 0 }], timing)
    const settle = el.lastElementChild!.animate([{ opacity: 1, offset: 0.91 }, { opacity: 0 }], timing)
    return () => {
      flight.cancel()
      lift.cancel()
      faceLight.cancel()
      settle.cancel()
    }
  }, [])
  return (
    <div className="taken-away" data-flight={revision} aria-hidden="true" ref={ref}>
      <CardImage id={face} small />
      <span className="flight-shadow" />
      <CardImage id="back" className="back" />
    </div>
  )
}
