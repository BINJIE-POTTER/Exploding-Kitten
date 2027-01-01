import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Hourglass } from 'lucide-react'
import { EFFECT_NAMES, type InHand } from '../../shared/cards'
import { REPLY_MS, type GameView } from '../../shared/protocol'
import { CardImage } from '../art'
import { useCountdown } from '../countdown'
import { skipMotion } from '../motionPreference'
import { tableMarks } from '../scene/layout'
import { IconButton, Modal } from '../ui'
import { VISION_STAGGER, VISION_GATHER_MS } from './timing'

export function Discard({ pile, close }: { pile: InHand[]; close: () => void }) {
  const [page, set] = useState(0)
  const perPage = 24
  const end = pile.length - page * perPage
  return (
    <Modal title="共享弃牌堆" variant="discard-list" onClose={close}>
      <div key={page} className="scroll-panel">
        <div className="discard-grid">
          {pile
            .slice(Math.max(0, end - perPage), end)
            .reverse()
            .map((id, i) => (
              <CardImage id={id} key={i} label />
            ))}
        </div>
        {!pile.length && <p className="fine">桌上还没有弃牌</p>}
      </div>
      {pile.length > 1 && (
        <footer>
          {pile.length > perPage && (
            <IconButton label="较新弃牌" onClick={() => set(page - 1)} disabled={!page}>
              <ChevronLeft />
            </IconButton>
          )}
          <p className="fine">最近打出的牌排在前面</p>
          {pile.length > perPage && (
            <IconButton label="较早弃牌" onClick={() => set(page + 1)} disabled={end <= perPage}>
              <ChevronRight />
            </IconButton>
          )}
        </footer>
      )}
    </Modal>
  )
}

const VISION_FLIGHT = 350
const visionTilt = (count: number, depth: number) => (count - 1 - 2 * depth) * 1.5
const labelDelay = (depth: number) => VISION_FLIGHT - 80 + depth * VISION_STAGGER + 'ms'

export function Vision({
  game,
  mine,
  gathering,
  revision,
}: {
  game: GameView
  mine: boolean
  gathering: boolean
  revision?: number
}) {
  const row = useRef<HTMLDivElement>(null!)
  const revealed = mine ? game.vision : undefined
  const visible = !!revealed
  const faces = revealed ?? Array<null>(Math.min(game.stockSize, 3)).fill(null)
  useLayoutEffect(() => {
    if (skipMotion()) return
    const board = row.current.closest('main')!
    const origin = board.getBoundingClientRect()
    const { deck, cardWidth } = tableMarks(board.clientWidth, board.clientHeight, game.stockSize)
    // Measure each resting slot before paint. Only the card moves, so the other
    // slots keep their final positions while the deck is dealt right to left.
    const slots = Array.from(row.current.children, (el) => {
      const box = el.getBoundingClientRect()
      const dx = origin.left + deck.x - (box.left + box.width / 2)
      const dy = origin.top + deck.y - (box.top + box.height / 2)
      const scale = cardWidth / parseFloat(getComputedStyle(el).width)
      return { el, dx, dy, scale }
    })
    const flights = slots.map(({ el, dx, dy, scale }, index) => {
      const tilt = visionTilt(faces.length, index)
      const pose = (x: number, y: number, size: number, roll: number, pitch: number, turn: number) =>
        `translate(${x}px, ${y}px) perspective(650px) rotateZ(${roll}deg) rotateX(${pitch}deg) rotateY(${visible ? turn : 0}deg) scale(${size})`
      return el.animate(
        [
          { transform: pose(dx, dy, scale, 3, 46, 180), visibility: 'hidden' },
          {
            offset: 0.24,
            transform: pose(dx * 0.87, dy * 0.87 - cardWidth * 0.32, scale * 1.07, -4, 20, 156),
            visibility: 'visible',
          },
          {
            offset: 0.71,
            transform: pose(dx * 0.12, dy * 0.12 - cardWidth * 0.17, 1.04, tilt * 1.45, 4, 16),
            easing: 'ease-out',
          },
          { transform: pose(0, 0, 1, tilt, 0, 0), visibility: 'visible' },
        ],
        gathering
          ? {
              duration: VISION_GATHER_MS - 70,
              delay: (faces.length - 1 - index) * 35,
              direction: 'reverse',
              fill: 'both',
            }
          : { duration: VISION_FLIGHT, delay: index * VISION_STAGGER, fill: 'backwards' },
      )
    })
    return () => flights.forEach((flight) => flight.cancel())
  }, [faces.length, game.stockSize, visible, gathering])
  return (
    <div
      className={'vision ' + (visible ? 'local' : 'away') + (gathering ? ' gathering' : '')}
      data-flight={revision}
      aria-hidden={gathering || undefined}
    >
      <div className="future" ref={row}>
        {faces.map((card, i) => (
          <div
            key={i}
            className="foresight"
            data-depth={i}
            style={{ transform: `rotateZ(${visionTilt(faces.length, i)}deg)` }}
          >
            <div className="flip">
              <CardImage id="back" className="reverse" />
              {card && <CardImage id={card} label />}
            </div>
          </div>
        ))}
      </div>
      {visible && faces.length > 0 && (
        <p className="top-of-deck">
          <span style={{ animationDelay: labelDelay(0) }}>顶</span>
          {faces.length > 1 && <span style={{ animationDelay: labelDelay(faces.length - 1) }}>底</span>}
        </p>
      )}
    </div>
  )
}

function ReplyTimer({ deadline }: { deadline: number }) {
  const bar = useRef<HTMLElement>(null)
  const seconds = useCountdown(deadline, REPLY_MS, bar)

  return (
    <div role="timer" aria-label="回应时间" className={'timer' + (seconds <= 3 ? ' urgent' : '')}>
      <span className="timer-track">
        <i ref={bar} />
      </span>
      <Hourglass aria-hidden="true" />
      <b>{seconds} 秒</b>
    </div>
  )
}

export function ReplyLine({
  game,
  until,
  offset,
}: {
  game: GameView
  until: number | null
  offset: number
}) {
  const p = game.phase
  if (p.kind !== 'reply') return null
  const vetoed = p.vetoes % 2 === 1
  return (
    <div className={'reply-line ' + (vetoed ? 'vetoed' : '')}>
      <div className="played">
        {p.cards.map((id, i) => (
          <CardImage key={i} id={id} label />
        ))}
        {p.vetoes > 0 && <CardImage className="veto-card" id="veto" />}
      </div>
      {(p.cards.length > 1 || p.vetoes > 0) && (
        <div className="response-text">
          {EFFECT_NAMES[p.action]}
          {p.vetoes > 0 && (vetoed ? ' · 已否决' : ' · 已恢复')}
        </div>
      )}
      {until && <ReplyTimer deadline={until + offset} />}
    </div>
  )
}
