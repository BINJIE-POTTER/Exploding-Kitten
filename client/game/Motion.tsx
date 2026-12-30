import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { Cue } from '../../shared/protocol'
import type { Face } from '../../shared/cards'
import { CardImage } from '../art'
import { tableMarks } from '../scene/layout'
import { DrawMark } from './DrawMark'

type Node = { x: number; y: number }
const duration = 990
export function lockTime(cue: Cue) {
  switch (cue.kind) {
    case 'draw':
    case 'taken':
      return duration
    case 'danger':
    case 'placed':
      return 510
    case 'defuse':
      return 940
    case 'effect':
      if (cue.action === 'shuffle') return 1020
      if (cue.action === 'attack' || cue.action === 'skip') return 690
      return 595
    case 'start':
      return 580
    case 'cancel':
      return 450
    default:
      return 0
  }
}

function pose(p: Node, w: number, z: number, x = 0, y = 0) {
  return (
    'translate(' +
    p.x +
    'px,' +
    p.y +
    'px) perspective(690px) rotateZ(' +
    z +
    'deg) rotateX(' +
    x +
    'deg) rotateY(' +
    y +
    'deg) scale(' +
    w / 100 +
    ')'
  )
}

// A flight starts from the projected deck, the opponent or the discard.
// The public variant never creates an element for a hidden card.
function Flight({
  cue,
  mine,
}: {
  cue: Extract<Cue, { kind: 'draw' | 'taken' }> | null
  mine: boolean
}) {
  const ref = useRef<HTMLDivElement>(null!)
  const face: Face = cue?.card ?? (cue ? 'back' : 'bomb')
  const missing = cue?.kind === 'taken' && cue.miss
  useLayoutEffect(() => {
    const el = ref.current,
      board = el.closest('main')!
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const w = board.clientWidth,
      h = board.clientHeight
    const { deck, pile, cat, center, cardWidth } = tableMarks(w, h)
    const grasp = { x: w * 0.5, y: h * 0.74 }
    const hiddenDraw = !mine && cue?.kind === 'draw'
    const y = mine ? center.y : cat.y + h * (hiddenDraw ? 0.043 : 0.026)
    const mid = { x: w * 0.5, y }
    const played = cue?.kind === 'taken'
    const start =
      cue === null
        ? { x: w * 0.5, y: h * 0.415 }
        : played
          ? cue.how === 'recover'
            ? pile
            : mine
              ? cat
              : grasp
          : deck
    const tile = board
      .querySelector<HTMLElement>('.tile[data-face="' + face + '"]')
      ?.getBoundingClientRect()
    const receive =
      mine && tile ? { x: tile.x + tile.width / 2, y: tile.y + tile.height / 2 } : mine ? grasp : cat
    const to = cue === null ? deck : missing ? mid : receive
    const size = Math.min(h * 0.156, w * 0.298, 144) * (hiddenDraw ? 0.59 : 1)
    const revolve = face !== 'back' && cue !== null
    let frames: Keyframe[]
    if (reduced) {
      frames = [
        { opacity: 1, transform: pose(mid, size, 0) },
        { opacity: 1, transform: pose(mid, size, 0) },
        { opacity: 0, transform: pose(mid, size, 0) },
      ]
    } else if (cue === null) {
      frames = [
        { transform: pose(start, size, -7), opacity: 1 },
        { transform: pose({ x: start.x, y: start.y - 25 }, size, 8, 0, 85), opacity: 1 },
        { transform: pose(to, cardWidth, 0, 44, 180), opacity: 0 },
      ]
    } else {
      frames = [
        {
          offset: 0,
          transform: pose(start, cardWidth, 1, played ? 0 : 45, revolve ? 180 : 0),
          opacity: 1,
        },
        {
          offset: 0.14,
          transform: pose(
            { x: (start.x + mid.x) * 0.5, y: mid.y - 18 },
            size * 0.89,
            -7,
            6,
            revolve ? 91 : 0,
          ),
          opacity: 1,
        },
        { offset: 0.29, transform: pose(mid, size, 0), opacity: 1, easing: 'ease-out' },
        {
          offset: 0.71,
          transform: pose({ x: mid.x, y: mid.y - 5 }, size * 1.025, 0),
          opacity: 1,
          easing: 'ease-in',
        },
        {
          offset: 1,
          transform: pose(
            to,
            missing ? size * 0.45 : mine ? (tile?.width ?? size) * 0.8 : cardWidth * 0.39,
            mine ? -5 : 6,
            0,
            mine ? 0 : 160,
          ),
          opacity: 0,
        },
      ]
    }
    const animation = el.animate(frames, {
      duration: reduced ? 360 : cue === null ? 515 : duration,
      easing: cue && !reduced ? 'linear' : 'ease',
      fill: 'forwards',
    })
    return () => animation.cancel()
  }, [cue, face, mine, missing])
  return (
    <div className={'flight spark-' + face} ref={ref}>
      <CardImage id={face} />
      {face !== 'back' && <CardImage className="back" id="back" />}
      {missing && <span className="miss">落空</span>}
      {face !== 'back' && !missing && <i className="card-spark" />}
      {mine && cue?.card && !missing && <DrawMark card={cue.card} />}
    </div>
  )
}

function Shuffle() {
  const ref = useRef<HTMLDivElement>(null!)
  useLayoutEffect(() => {
    const layer = ref.current,
      w = layer.clientWidth,
      h = layer.clientHeight
    const { deck, center, cardWidth } = tableMarks(w, h)
    const radius = Math.min(w * 0.29, cardWidth * 1.72)
    const animations = Array.from(layer.children, (el, i) => {
      const side = i % 2 === 0 ? 1 : -1
      const offset = (i - 5.5) * 1.8
      const peak = { x: center.x + radius * side, y: center.y - 42 + offset }
      const spin = { x: center.x - radius * side * 0.6, y: center.y + side * cardWidth * 0.48 + offset }
      return el.animate(
        [
          { offset: 0, transform: pose(deck, cardWidth, 2, 46), opacity: 0 },
          { offset: 0.09, transform: pose(deck, cardWidth, 0, 46), opacity: 1 },
          { offset: 0.32, transform: pose(peak, cardWidth * 1.03, side * 37, 16), opacity: 1 },
          { offset: 0.56, transform: pose(spin, cardWidth * 1.07, side * 170, 29, 180), opacity: 1 },
          {
            offset: 0.8,
            transform: pose(
              { x: deck.x + side * 19, y: deck.y - 41 + offset },
              cardWidth,
              side * 350,
              9,
              335,
            ),
            opacity: 1,
          },
          { offset: 1, transform: pose(deck, cardWidth, side * 360 + 2, 46, 360), opacity: 0 },
        ],
        { duration: 787, delay: i * 18, fill: 'both', easing: 'ease-in-out' },
      )
    })
    return () => animations.forEach((a) => a.cancel())
  }, [])
  return (
    <div className="shuffle-show" ref={ref}>
      {Array.from({ length: 12 }, (_, i) => (
        <CardImage key={i} id="back" />
      ))}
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

export function Motion({ cue, mine }: { cue: Cue; mine: boolean }) {
  let effect
  switch (cue.kind) {
    case 'draw':
    case 'taken':
      effect = <Flight cue={cue} mine={mine} />
      break
    case 'placed':
      effect = <Flight cue={null} mine={mine} />
      break
    case 'defuse':
      effect = <Cut />
      break
    case 'explosion':
      effect = (
        <div className="blast">
          <CardImage id="bomb" />
          <i />
          <b />
          <Sparks n={37} />
        </div>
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
      if (cue.action === 'shuffle') effect = <Shuffle />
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
}
