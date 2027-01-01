import { memo, useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { Cue } from '../../shared/protocol'
import { CardImage } from '../art'
import { skipMotion } from '../motionPreference'
import { tableMarks } from '../scene/layout'
import { BOMB_REVEAL_MS, DRAW_MS, RETURN_MS } from './timing'
import { cardPosition, pose } from './Flight'
import { Shuffle } from './Shuffle'

// Bombs and the other player's face-down draws stay above the board.
function StockDraw({ bomb = false, stock }: { bomb?: boolean; stock: number }) {
  const ref = useRef<HTMLDivElement>(null!)
  useLayoutEffect(() => {
    if (skipMotion()) return
    const el = ref.current
    const board = el.closest('main')!
    const { deck, cat, cardWidth } = tableMarks(board.clientWidth, board.clientHeight, stock + 1)
    const start = pose(deck, cardWidth, 3, 46, bomb ? 180 : 0)
    const lift = { x: deck.x + cardWidth * 0.17, y: deck.y - cardWidth * 0.36 }
    if (!bomb) {
      const back = el.animate(
        [
          { transform: start, visibility: 'visible', opacity: 1 },
          { offset: 0.32, transform: pose(lift, cardWidth, -9, 20), opacity: 1 },
          { offset: 0.82, transform: pose(cat, cat.scale * 0.4, 6), opacity: 1 },
          { transform: pose(cat, cat.scale * 0.346, 0), visibility: 'hidden', opacity: 0 },
        ],
        { duration: DRAW_MS, easing: 'ease-in-out', fill: 'forwards' },
      )
      return () => back.cancel()
    }

    const target = board.querySelector<HTMLElement>('.threat, .blast')
    if (!target) return
    const end = cardPosition(target, board)
    const flight = el.animate(
      [
        { transform: start, visibility: 'visible' },
        { offset: 0.3, transform: pose(lift, cardWidth * 1.07, -6, 24, 150) },
        { transform: pose(end, target.offsetWidth, -5), visibility: 'hidden' },
      ],
      { duration: BOMB_REVEAL_MS, easing: 'ease-in-out' },
    )
    const arrival = target.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: BOMB_REVEAL_MS - 40,
      duration: 40,
      fill: 'backwards',
    })
    return () => {
      flight.cancel()
      arrival.cancel()
    }
  }, [bomb, stock])
  return (
    <div className="draw-flight" ref={ref}>
      {bomb && <CardImage id="bomb" />}
      <CardImage id="back" className={bomb ? 'back' : undefined} />
    </div>
  )
}

function ReturnBomb({ mine, stock }: { mine: boolean; stock: number }) {
  const ref = useRef<HTMLDivElement>(null!)
  useLayoutEffect(() => {
    if (skipMotion()) return
    const el = ref.current,
      board = el.closest('main')!
    const w = board.clientWidth,
      h = board.clientHeight
    const { deck, cardWidth } = tableMarks(w, h, stock)
    // The secret insertion position stays on the owner's screen. The
    // other player always sees the same neutral return, regardless of depth.
    // Measure at hand-off, not on submit. An arrow adjustment may still
    // be moving the slot while we wait for the server.
    const slot = mine ? board.querySelector<HTMLElement>('.placement.returning .bomb-slot') : null
    const print = mine
      ? board.querySelector<HTMLElement>('.placement.returning :is(.bomb-slot, .only-slot) img')
      : null
    const start = print ? cardPosition(slot ?? print, board) : { x: w * 0.5, y: h * 0.415 }
    const size = Math.min(h * 0.156, w * 0.298, 144)
    const poseAt = (
      point: { x: number; y: number },
      width: number,
      angle: number,
      pitch: number,
      turn: number,
      twist = 0,
      squeeze = 1,
    ) =>
      `translate(${point.x}px,${point.y}px) rotateZ(${angle}deg) perspective(650px) rotateX(${pitch}deg) rotateZ(${twist}deg) rotateY(${turn}deg) scale(${width / 100}) scaleX(${squeeze})`
    const timing = { duration: RETURN_MS, fill: 'forwards' } as const
    const animation = el.animate(
      [
        {
          visibility: 'visible',
          transform:
            slot && print
              ? poseAt(start, print.offsetWidth, -2, 0, 0, 90, 0.3)
              : poseAt(start, print?.offsetWidth ?? size, -6, 0, 0),
          easing: 'ease-in-out',
        },
        {
          offset: 0.43,
          transform: poseAt(
            { x: (start.x + w * 0.5) / 2, y: Math.min(start.y - 25, h * 0.365) },
            size,
            6,
            10,
            58,
          ),
          easing: 'ease-in-out',
        },
        { offset: 0.92, transform: poseAt(deck, cardWidth, 3, 46, 180) },
        { transform: poseAt(deck, cardWidth, 3, 46, 180), visibility: 'hidden' },
      ],
      timing,
    )
    const landing = el.lastElementChild!.animate([{ opacity: 1, offset: 0.86 }, { opacity: 0 }], timing)
    return () => {
      animation.cancel()
      landing.cancel()
    }
  }, [])
  return (
    <div className="return-bomb" ref={ref}>
      <CardImage id="bomb" />
      <CardImage className="back" id="back" />
    </div>
  )
}

function Sparks({ n = 16 }: { n?: number }) {
  return (
    <div className="sparks">
      {Array.from({ length: n }, (_, i) => {
        const a = 2.399963 * i
        const radius = 40 + ((i * 43) % 83)
        return (
          <i
            key={i}
            style={
              {
                '--sx': Math.cos(a) * radius + 'px',
                '--sy': Math.sin(a) * radius + 'px',
                '--r': i * 37 + 'deg',
                '--delay': (i % 6) * 17 + 'ms',
              } as CSSProperties
            }
          />
        )
      })}
    </div>
  )
}

function Cut() {
  return (
    <div className="cut">
      <div className="half left">
        <CardImage id="bomb" />
      </div>
      <div className="half right">
        <CardImage id="bomb" />
      </div>
      <svg viewBox="0 0 160 128" aria-hidden="true">
        <g className="blade first">
          <path fill="#142126" stroke="#969985" d="M28 34L58 52 147 99 132 100 53 62 25 46Z" />
          <path fill="#c6b98d" d="M81 68L146 99 129 93Z" />
          <circle cx="29" cy="40" r="15" stroke="#233237" strokeWidth="8" fill="none" />
        </g>
        <g className="blade second">
          <path fill="#1d2b30" stroke="#a3ac9f" d="M28 95L59 75 147 30 133 29 53 66 25 82Z" />
          <path fill="#fff0c8" d="M81 65L145 30 131 33Z" />
          <circle cx="29" cy="88" r="15" stroke="#27383a" strokeWidth="8" fill="none" />
        </g>
        <circle cx="80" cy="64" r="6" fill="#b99254" stroke="#f9d892" strokeWidth="1.3" />
        <path d="M77 67L83 61" stroke="#172027" strokeWidth="2" />
      </svg>
      <Sparks />
    </div>
  )
}

export const Motion = memo(function Motion({
  cue,
  mine,
  stock,
  revision,
}: {
  cue: Cue
  mine: boolean
  stock: number
  revision: number
}) {
  let effect
  switch (cue.kind) {
    case 'draw':
      if (!mine) effect = <StockDraw stock={stock} />
      break
    case 'danger':
      effect = <StockDraw bomb stock={stock} />
      break
    case 'placed':
      effect = <ReturnBomb stock={stock} mine={mine} />
      break
    case 'defuse':
      effect = <Cut />
      break
    case 'explosion':
      effect = (
        <>
          <StockDraw bomb stock={stock} />
          <div className="blast">
            <CardImage id="bomb" />
            <i />
            <b />
            <Sparks n={37} />
          </div>
        </>
      )
      break
    case 'cancel':
      effect = (
        <div className="seal">
          <CardImage id="veto" />
        </div>
      )
      break
    case 'effect':
      if (cue.action === 'shuffle') effect = <Shuffle stock={stock} />
      if (cue.action === 'attack')
        effect = (
          <div className="claws">
            <i />
            <i />
            <i />
            <Sparks />
          </div>
        )
      if (cue.action === 'skip')
        effect = (
          <div className="skip-show">
            <CardImage id="skip" />
            <Sparks />
          </div>
        )
      break
    default:
      break
  }
  // Instant resolutions skip the reply overlay. Show the opponent's
  // actual play on its way to the pile while the effect starts.
  const played = cue.kind === 'effect' && !mine && cue.played?.[0] !== 'skip' && cue.played
  if (!effect && !played) return null
  return (
    <div
      className={'motion ' + (mine ? 'toward-rival' : 'toward-me') + ' fx-' + cue.kind}
      data-flight={revision}
      aria-hidden="true"
    >
      {played && (
        <div className="quick-play">
          {played.map((card, i) => (
            <CardImage key={i} id={card} />
          ))}
        </div>
      )}
      {effect}
    </div>
  )
})
