import { useLayoutEffect, useRef, type RefObject } from 'react'
import { skipMotion } from '../motionPreference'
import type { FlightSource } from './Flight'
import type { Slot, Stack } from './select'
import { DRAW_MS, TAKE_MS } from './timing'

export function useHandReflow(
  ref: RefObject<HTMLDivElement | null>,
  stacks: Stack[],
  slots: Slot[],
  hand: boolean,
  flight: FlightSource['kind'] | undefined,
  departed: boolean,
) {
  // Lay out the new hand once. Animate the displacement from the previous
  // slots so the browser can move the cards without reflowing every frame.
  const previous = useRef(new Map<number, Slot>())
  const slides = useRef(new WeakMap<Element, Animation>())
  useLayoutEffect(() => {
    if (!hand) return
    const last = previous.current
    previous.current = new Map(slots.map((slot, i) => [stacks[i].index, slot]))
    if (
      !last.size ||
      !slots.length ||
      skipMotion() ||
      (last.size === slots.length && stacks.every((s) => last.has(s.index)))
    )
      return
    const cards = ref.current!.children
    // Read interrupted transforms together before starting any replacements.
    // Their translations are relative to the previous resting slot.
    const moves = slots.flatMap((next, i) => {
      const old = last.get(stacks[i].index)
      const card = cards[i]
      if (!old || card.classList.contains('arriving')) return []
      const animation = slides.current.get(card)
      const pose =
        animation?.playState === 'running'
          ? new DOMMatrixReadOnly(getComputedStyle(card).transform)
          : null
      const x = old.x + (pose?.e ?? 0) - next.x
      const y = old.y + (pose?.f ?? 0) - next.y
      const angle = pose ? (Math.atan2(pose.b, pose.a) * 180) / Math.PI : old.angle
      const scale = (old.width / next.width) * (pose ? Math.hypot(pose.a, pose.b) : 1)
      return [{ card, next, x, y, angle, scale, animation }]
    })
    const changingRows = slots.at(-1)!.row !== Math.max(...Array.from(last.values(), (s) => s.row))
    // Open the gap as the card turns, and start closing one only after
    // the departing face has cleared the cards on either side.
    let delay = departed ? 65 : 0
    if (flight) delay = flight === 'draw' ? DRAW_MS * 0.22 : TAKE_MS * 0.32
    for (const { card, next, x, y, angle, scale, animation } of moves) {
      animation?.cancel()
      const slide = card.animate(
        [
          {
            transform: `translate(${x}px,${y}px) rotate(${angle}deg) scale(${scale})`,
          },
          { transform: `translate(0,0) rotate(${next.angle}deg) scale(1)` },
        ],
        {
          duration: changingRows ? 395 : 290,
          delay,
          fill: 'backwards',
          easing: changingRows ? 'cubic-bezier(.34,.06,.24,1)' : 'cubic-bezier(.25,.12,.24,1)',
        },
      )
      slides.current.set(card, slide)
    }
  }, [hand, slots, stacks, ref, departed, flight])
}
