import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Check } from 'lucide-react'
import { CardImage, DETAILS } from '../art'
import { TITLES, countOf, type InHand } from '../../shared/cards'
import { closest, positionSlots, type RackKind, type Stack } from './select'
import { useMeasured } from './measure'

type Gesture = {
  id: number
  anchor: number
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
  stamp: string
  start: boolean
  active: (item: Stack) => boolean
  choose: (item: Stack) => void
  onPreview: (active: boolean) => void
}

export function Rack({
  mode,
  stacks,
  picked,
  selectedIndex,
  blocked,
  stamp,
  start,
  active,
  choose,
  onPreview,
}: Props) {
  const { ref, width, height } = useMeasured<HTMLDivElement>()
  const slots = positionSlots(width, height, stacks.length, mode)
  const gesture = useRef<Gesture | null>(null)
  const [focus, setFocus] = useState(-1)
  const [inspect, inspectCard] = useState(false)
  const hovered = stacks[focus]
  const blind = mode === 'blind'
  const hand = mode === 'hand'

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
    return () => {
      if (gesture.current) clearTimeout(gesture.current.timer)
    }
  }, [stamp, blocked])

  const over = (e: PointerEvent) => {
    const rect = ref.current!.getBoundingClientRect()
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
      return -1
    return closest(slots, e.clientX - rect.left, e.clientY - rect.top)
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (blocked || !e.isPrimary || e.button !== 0 || gesture.current) return
    // During reflow the visible card may still be moving to its new slot.
    // Preserve that card for taps, then use slot centres once a glide starts.
    const tile = e.target instanceof Element ? e.target.closest<HTMLElement>('.tile') : null
    const i = tile ? stacks.findIndex((s) => s.index === Number(tile.dataset.index)) : over(e)
    if (i < 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const drag: Gesture = {
      id: e.pointerId,
      anchor: i,
      startX: e.clientX,
      startY: e.clientY,
      held: false,
      moved: false,
      timer: 0,
    }
    if (!blind)
      drag.timer = window.setTimeout(() => {
        if (gesture.current !== drag) return
        drag.held = true
        inspectCard(true)
      }, 490)
    gesture.current = drag
    setFocus(i)
    onPreview(true)
  }
  const destination = (e: PointerEvent, drag: Gesture) => {
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= 7)
      return drag.anchor
    if (!drag.moved) {
      clearTimeout(drag.timer)
      drag.moved = true
    }
    return over(e)
  }
  const move = (e: PointerEvent) => {
    const drag = gesture.current
    if (!drag || e.pointerId !== drag.id) return
    setFocus(destination(e, drag))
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
        ref={ref}
        role="group"
        aria-label={label[mode]}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onContextMenu={(e) => e.preventDefault()}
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
        {slots.map(({ x, y, width: w, angle }, i) => {
          const item = stacks[i]
          const n = hand
            ? countOf(picked, item.face === 'back' ? 'bomb' : item.face)
            : Number(item.index === selectedIndex)
          const chosen = n > 0
          const offset = Math.min(4, Math.max(0, item.copies - n - 1))
          const accessible = blind
            ? '牌背 ' + (item.index + 1)
            : (hand ? '手牌' : '') + TITLES[item.face]
          const enabled = active(item)
          return (
            <button
              type="button"
              key={mode + item.index}
              data-face={item.face}
              data-index={item.index}
              aria-label={accessible}
              aria-pressed={chosen}
              aria-disabled={!enabled || blocked}
              className={[
                'tile',
                focus === i ? 'aim' : '',
                chosen ? 'chosen' : '',
                !enabled && !chosen ? 'muted' : '',
                start ? 'dealing' : '',
              ].join(' ')}
              style={
                {
                  left: x,
                  top: y,
                  width: w,
                  '--angle': angle + 'deg',
                  '--delay': Math.min(i * 30, 210) + 'ms',
                  '--lift': Math.min(w * 0.22, 20) + 'px',
                  zIndex: focus === i ? 70 : chosen ? 40 + i : i,
                } as CSSProperties
              }
              onClick={(e) => {
                if (e.detail === 0 && !blocked) choose(item)
              }}
            >
              <span className="surface">
                {Array.from({ length: offset }, (_, k) => {
                  const depth = offset - k
                  return (
                    <span
                      className="under"
                      key={k}
                      style={{
                        transform:
                          'translate(' +
                          depth * 0.42 +
                          'px, ' +
                          -depth * Math.min(5, w * 0.065) +
                          'px) rotate(' +
                          -depth * 1.8 +
                          'deg)',
                      }}
                    >
                      <CardImage id={item.face} small />
                    </span>
                  )
                })}
                <CardImage id={item.face} small className="front" />
                {chosen && (
                  <span className="selected-marks">
                    {Array.from({ length: n }, (_, i) => (
                      <i key={i}>
                        <Check size={12} strokeWidth={3} />
                      </i>
                    ))}
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>
      {hovered && (
        <div className={'inspection ' + (inspect ? 'expanded' : '')}>
          <div className="inspection-card" key={hovered.index}>
            <CardImage id={hovered.face} />
          </div>
          {inspect && hovered.face !== 'back' && <div className="detail">{DETAILS[hovered.face]}</div>}
        </div>
      )}
    </>
  )
}
