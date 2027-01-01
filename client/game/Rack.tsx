import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { HandTile } from './HandTile'
import { CardImage, DETAILS } from '../art'
import { HAND_CARDS, countOf, type InHand } from '../../shared/cards'
import { closest, positionSlots, type RackKind, type Stack } from './select'
import { useMeasured } from './measure'
import { TakenAway, type Arrival, type Departure } from './Flight'
import { useHandReflow } from './reflow'

type Gesture = {
  id: number
  bounds: DOMRect
  index: number
  startX: number
  startY: number
  timer: number
  held: boolean
  moved: boolean
}
const label: Record<RackKind, string> = {
  hand: '手牌',
  blind: '对手的牌背',
  name: '选择牌名',
  recover: '共享弃牌',
}
type Props = {
  mode: RackKind
  stacks: Stack[]
  picked: InHand[]
  selectedIndex: number
  blocked: boolean
  stowed?: boolean
  stamp: string
  start: boolean
  received?: Arrival
  departed?: Departure
  moves?: ReadonlyMap<InHand, InHand[]>
  choose: (item: Stack) => void
  onPreview: (active: boolean) => void
}

export function Rack({
  mode,
  stacks,
  picked,
  selectedIndex,
  blocked,
  stowed,
  stamp,
  start,
  received,
  departed,
  moves,
  choose,
  onPreview,
}: Props) {
  const { ref, width, height } = useMeasured<HTMLDivElement>()
  const slots = useMemo(
    () => positionSlots(width, height, stacks.length, mode),
    [width, height, stacks.length, mode],
  )
  const gesture = useRef<Gesture | null>(null)
  const [focus, setFocus] = useState(-1)
  const [inspect, inspectCard] = useState(false)
  const hovered = stacks[focus]
  const blind = mode === 'blind'
  const hand = mode === 'hand'
  useHandReflow(ref, stacks, slots, hand, received?.source?.kind, !!departed)
  // The authoritative hand has already lost one copy. Reconstruct just
  // the previous slot, including the case where an entire pile disappeared.
  const oldSlot = useMemo(() => {
    if (!departed) return
    const id = HAND_CARDS.indexOf(departed.face)
    const index = stacks.filter((item) => item.index < id).length
    const gone = Number(stacks[index]?.index !== id)
    const slot = positionSlots(width, height, stacks.length + gone, 'hand')[index]
    // When a whole stack leaves, the right neighbour has already moved
    // down one z-index. It must still cover the card on its way out.
    return slot && { slot, layer: index - gone }
  }, [departed?.face, stacks, width, height])

  const clear = () => {
    const drag = gesture.current
    if (drag) clearTimeout(drag.timer)
    gesture.current = null
    setFocus(-1)
    inspectCard(false)
    onPreview(false)
  }
  useLayoutEffect(() => {
    clear()
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    return () => {
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
      if (gesture.current) clearTimeout(gesture.current.timer)
    }
  }, [stamp, blocked, width, height])

  const over = (e: PointerEvent, rect: DOMRect, previous = -1) => {
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
      return -1
    return closest(slots, e.clientX - rect.left, e.clientY - rect.top, previous)
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (blocked || !e.isPrimary || e.button !== 0 || gesture.current) return
    // During reflow the visible card may still be moving to its new slot.
    // Preserve that card for taps, then use slot centres once a glide starts.
    const tile = e.target instanceof Element ? e.target.closest<HTMLElement>('.tile') : null
    const bounds = e.currentTarget.getBoundingClientRect()
    const i = tile ? stacks.findIndex((s) => s.index === Number(tile.dataset.index)) : over(e, bounds)
    if (i < 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const drag: Gesture = {
      id: e.pointerId,
      bounds,
      index: i,
      startX: e.clientX,
      startY: e.clientY,
      held: false,
      moved: false,
      timer: 0,
    }
    // A tap commits on release. Only a deliberate glide or long press
    // takes over the centre of the table, even for an already raised card.
    if (!blind)
      drag.timer = window.setTimeout(() => {
        if (gesture.current !== drag) return
        drag.held = true
        setFocus(i)
        onPreview(true)
        inspectCard(true)
      }, 490)
    gesture.current = drag
  }
  const destination = (e: PointerEvent, drag: Gesture, preview = false) => {
    if (!drag.moved) {
      const slop = e.pointerType === 'touch' ? 12 : 7
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= slop) return drag.index
      clearTimeout(drag.timer)
      drag.moved = true
    }
    const next = over(e, drag.bounds, drag.index)
    // Briefly crossing the outer edge should not repeatedly tear down
    // the preview. On release always use the strict hit area.
    if (next < 0 && preview && drag.index >= 0) {
      const last = slots[drag.index]
      if (
        Math.abs(e.clientX - drag.bounds.left - last.x) <= last.halfX + 8 &&
        Math.abs(e.clientY - drag.bounds.top - last.y) <= last.halfY + 8
      )
        return drag.index
    }
    drag.index = next
    return drag.index
  }
  const move = (e: PointerEvent) => {
    const drag = gesture.current
    if (!drag || e.pointerId !== drag.id) return
    const prior = drag.moved || drag.held ? drag.index : -1
    const index = destination(e, drag, true)
    if ((drag.moved || drag.held) && index !== prior) {
      setFocus(index)
      onPreview(index >= 0)
    }
  }
  const up = (e: PointerEvent) => {
    const drag = gesture.current
    if (!drag || e.pointerId !== drag.id) return
    const item = stacks[destination(e, drag)]
    clear()
    if (!blocked && item && !drag.held) choose(item)
  }
  const cancel = (e: PointerEvent) => {
    if (gesture.current?.id === e.pointerId) clear()
  }
  return (
    <>
      <div
        className={'rack ' + mode}
        inert={stowed}
        aria-hidden={stowed || undefined}
        ref={ref}
        role="group"
        aria-label={label[mode]}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(event) => {
          if (event.detail !== 0 || blocked || !(event.target instanceof Element)) return
          const button = event.target.closest<HTMLElement>('.tile')
          const item = stacks.find((s) => s.index === Number(button?.dataset.index))
          if (item) choose(item)
        }}
        onKeyDown={(e) => {
          if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
          const buttons = Array.from(ref.current!.querySelectorAll('button'))
          const index = buttons.indexOf(e.target as HTMLButtonElement)
          if (index < 0) return
          e.preventDefault()
          let dest = index + (e.key === 'ArrowRight' ? 1 : -1)
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            const row = slots[index].row + (e.key === 'ArrowUp' ? -1 : 1)
            let dx = Infinity
            dest = index
            slots.forEach((slot, i) => {
              const distance = Math.abs(slot.x - slots[index].x)
              if (slot.row === row && distance < dx) {
                dx = distance
                dest = i
              }
            })
          }
          buttons[dest]?.focus()
        }}
      >
        {slots.map((slot, i) => {
          const item = stacks[i]
          const selected =
            hand && item.face !== 'back'
              ? countOf(picked, item.face)
              : Number(item.index === selectedIndex)
          return (
            <HandTile
              key={item.index}
              {...item}
              mode={mode}
              order={i}
              slot={slot}
              next={slots[i + 1]}
              selected={selected}
              aimed={focus === i}
              enabled={!stowed && (!hand || (item.face !== 'back' && !!moves?.has(item.face)))}
              blocked={blocked}
              start={start}
              incoming={hand && received?.face === item.face ? received : undefined}
            />
          )
        })}
        {departed && oldSlot && (
          <TakenAway
            key={departed.revision}
            revision={departed.revision}
            face={departed.face}
            slot={oldSlot.slot}
            index={oldSlot.layer}
          />
        )}
      </div>
      {hovered && (
        <div className={'inspection ' + (inspect ? 'expanded' : '')}>
          <div className="inspection-card">
            <CardImage id={hovered.face} />
          </div>
          {inspect && hovered.face !== 'back' && <div className="detail">{DETAILS[hovered.face]}</div>}
        </div>
      )}
    </>
  )
}
