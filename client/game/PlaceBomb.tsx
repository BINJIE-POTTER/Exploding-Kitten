import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import { flushSync } from 'react-dom'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { CardImage } from '../art'
import { faceUrl, imageSource } from '../assets'
import { skipMotion } from '../motionPreference'
import { Action } from '../ui'
import '../styles/placement.css'

type Props = {
  max: number
  busy: boolean
  returning: boolean
  submit: (index: number) => void
}
type Drag = {
  id: number
  original: number
  top: number
  travel: number
  grip?: { y: number; offset: number }
}

// Reuse the same nodes. Only edges crossed by the moving cut change sides.
function cutEdges(layers: number) {
  return Array.from({ length: layers }, (_, i) => {
    const style = { zIndex: layers - i }
    return {
      above: <i key={i} style={style} />,
      below: <i key={i} style={style} className="below" />,
    }
  })
}

function depthLabel(index: number, max: number) {
  if (index === 0) return '下一张就是炸弹'
  if (index === max) return `最后一张是炸弹（第 ${index + 1} 张）`
  return `从上往下，第 ${index + 1} 张是炸弹`
}

export function PlaceBomb({ max, busy, returning, submit }: Props) {
  const [index, set] = useState(0)
  const [cursor, move] = useState(0)
  const split = Math.round(cursor)
  const stack = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const bomb = useRef<HTMLImageElement>(null)
  const drag = useRef<Drag | null>(null)
  const [dragging, setDragging] = useState(false)
  const [markerSide, setMarkerSide] = useState<'left' | 'right'>('left')
  const cancel = useCallback(() => {
    const pointer = drag.current
    if (!pointer) return
    drag.current = null
    if (slider.current?.hasPointerCapture(pointer.id)) slider.current.releasePointerCapture(pointer.id)
    set(pointer.original)
    setDragging(false)
  }, [])
  useLayoutEffect(() => {
    if (!dragging) return
    if (busy) return cancel()
    // A browser can suspend a gesture without a pointercancel. The saved
    // gap centres also become invalid when the viewport changes size.
    window.addEventListener('blur', cancel)
    window.addEventListener('resize', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      window.removeEventListener('resize', cancel)
      document.removeEventListener('visibilitychange', cancel)
    }
  }, [busy, dragging, cancel])
  // Each change of destination starts at the last painted position. Moving
  // the whole cut keeps the card inside its gap even on a top-to-bottom jump.
  useLayoutEffect(() => {
    if (dragging || returning || cursor === index) return
    if (skipMotion()) return move(index)
    const start = performance.now()
    const duration = 110 + Math.min(110, Math.abs(index - cursor) * 6)
    let frame: number
    const step = (time: number) => {
      const t = Math.max(0, (time - start) / duration)
      if (t >= 1 || skipMotion()) return move(index)
      move(index + (cursor - index) * (1 - t) ** 3)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [index, dragging, returning])
  useLayoutEffect(() => {
    const input = slider.current
    if (!input) return
    // Pointer capture owns the drag. On touch, a native range thumb would
    // also change the value before React can apply the selected gap.
    const preventNativeDrag = (event: TouchEvent) => event.preventDefault()
    input.addEventListener('touchstart', preventNativeDrag, { passive: false })
    return () => input.removeEventListener('touchstart', preventNativeDrag)
  }, [])
  const follow = (e: PointerEvent<HTMLInputElement>) => {
    const pointer = drag.current
    if (pointer?.id !== e.pointerId) return
    let y = e.clientY
    const grip = pointer.grip
    if (grip) {
      // Picking up the edge of the bomb must not jump several slots. Let
      // the finger settle, then ease the offset out over the first few mm.
      const dy = y - grip.y
      if (Math.abs(dy) <= 3) {
        y = grip.y - grip.offset
      } else {
        const span = dy * grip.offset < 0 ? Math.max(22, Math.abs(grip.offset)) : 12
        const remaining = Math.max(0, 1 - (Math.abs(dy) - 3) / span)
        y -= (grip.offset + Math.sign(dy) * 3) * remaining
        if (!remaining) pointer.grip = undefined
      }
    }
    // Pointer coordinates and the rotated print use different subpixel
    // precision. Keep thousandths of a card so a half step always rounds
    // down the pile, both in the visible gap and the submitted index.
    const progress = Math.min(1, Math.max(0, (y - pointer.top) / pointer.travel))
    const next = Math.round(progress * max * 1000) / 1000
    const selected = Math.round(next)
    // React can defer continuous pointer events past the next paint.
    if (next !== cursor || index !== selected)
      flushSync(() => {
        move(next)
        set(selected)
      })
  }
  const start = (e: PointerEvent<HTMLInputElement>) => {
    // Use the visible gap centres, independent of the browser's range thumb.
    e.preventDefault()
    if (busy || drag.current || !e.isPrimary || e.button !== 0) return
    const input = e.currentTarget
    const track = stack.current!.getBoundingClientRect()
    const travel = track.height
    if (!travel) return
    // Range inputs and transformed prints round differently at half steps.
    // Anchor zero to the actual print inside the moving slot.
    const face = bomb.current!.getBoundingClientRect()
    const center = face.top + face.height / 2
    const top = track.top + (center - slot.current!.getBoundingClientRect().top)
    const offset = e.clientY - center
    // Preserve the grip even when a thumb lands near the corner.
    const onBomb =
      e.pointerType === 'touch' &&
      e.clientX >= face.left &&
      e.clientX <= face.right &&
      e.clientY >= face.top &&
      e.clientY <= face.bottom
    input.setPointerCapture(e.pointerId)
    input.focus({ preventScroll: true })
    drag.current = {
      id: e.pointerId,
      original: index,
      top,
      travel,
      grip: onBomb && Math.abs(offset) > 1 ? { y: e.clientY, offset } : undefined,
    }
    setMarkerSide(e.clientX < track.left + track.width / 2 ? 'right' : 'left')
    setDragging(true)
    follow(e)
  }
  const finish = (e: PointerEvent<HTMLInputElement>) => {
    if (drag.current?.id !== e.pointerId) return
    follow(e)
    drag.current = null
    setDragging(false)
  }
  const interrupt = (e: PointerEvent<HTMLInputElement>) => {
    if (drag.current?.id === e.pointerId) cancel()
  }
  const back = imageSource(faceUrl('back'))
  const edges = useMemo(() => cutEdges(max), [max])
  const layers = useMemo(
    () => edges.map((edge, i) => (i < split ? edge.above : edge.below)),
    [edges, split],
  )
  return (
    <div className={returning ? 'placement returning' : 'placement'} inert={returning}>
      <section className="place-content" aria-label="把炸弹放回牌堆">
        <header>
          <h2>把炸弹放回牌堆</h2>
          <p>{max ? `还剩 ${max} 张牌 · 上下拖动选位置` : '牌堆里没有其他牌了'}</p>
        </header>
        {max > 0 ? (
          <>
            <div
              className="deck-cut"
              style={
                {
                  '--layers': max,
                  '--print': 'url("' + (back.srcSet ?? back.src) + '")',
                } as CSSProperties
              }
              data-dragging={dragging || undefined}
            >
              <div
                className={max >= 24 ? 'cut-stack dense' : 'cut-stack'}
                aria-hidden="true"
                ref={stack}
              >
                {layers}
              </div>
              <div
                ref={slot}
                className="bomb-slot"
                aria-hidden="true"
                style={{ '--depth': cursor / max } as CSSProperties}
              >
                <CardImage id="bomb" ref={bomb} />
                <span className="depth-marker" data-side={markerSide}>
                  {split === 0 ? '顶' : split === max ? '底' : split + 1}
                </span>
              </div>
              <input
                ref={slider}
                type="range"
                aria-label="放回深度"
                aria-orientation="vertical"
                aria-valuetext={depthLabel(index, max)}
                min={0}
                max={max}
                step={1}
                value={index}
                disabled={busy}
                onPointerDown={start}
                onPointerMove={follow}
                onPointerUp={finish}
                onPointerCancel={interrupt}
                onLostPointerCapture={interrupt}
                onChange={(event) => {
                  if (!drag.current) set(event.target.valueAsNumber)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                  event.preventDefault()
                  set(Math.min(max, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1))))
                }}
              />
            </div>
            <div className="depth-step" inert={dragging}>
              <output aria-live="off">{depthLabel(split, max)}</output>
              <button disabled={busy || index === 0} onClick={() => set(0)}>
                顶部
              </button>
              <button
                aria-label="向上移一张"
                disabled={busy || index === 0}
                onClick={() => set(index - 1)}
              >
                <ArrowUp />
                上移一张
              </button>
              <button
                aria-label="向下移一张"
                disabled={busy || index === max}
                onClick={() => set(index + 1)}
              >
                <ArrowDown />
                下移一张
              </button>
              <button disabled={busy || index === max} onClick={() => set(max)}>
                底部
              </button>
            </div>
          </>
        ) : (
          <div className="only-slot">
            <CardImage id="bomb" ref={bomb} />
            <output>{depthLabel(0, 0)}</output>
          </div>
        )}
        <Action disabled={busy} inert={dragging} onClick={() => submit(index)}>
          放回
        </Action>
      </section>
    </div>
  )
}
