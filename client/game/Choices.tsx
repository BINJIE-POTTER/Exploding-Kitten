import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { EFFECT_NAMES, type InHand } from '../../shared/cards'
import { REPLY_MS, type GameView } from '../../shared/protocol'
import { CardImage } from '../art'
import { Action, Divider, IconButton, Modal } from '../ui'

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
    </Modal>
  )
}

export function PlaceBomb({
  max,
  submit,
  busy,
}: {
  max: number
  submit: (index: number) => void
  busy: boolean
}) {
  const [index, set] = useState(0)
  return (
    <div className="placement">
      <div className="place-content">
        <div className="bomb-mini">
          <CardImage id="bomb" />
        </div>
        <Divider>秘密放回</Divider>
        <div className="depth-step">
          <IconButton label="向上移一张" disabled={!index || busy} onClick={() => set(index - 1)}>
            <Minus />
          </IconButton>
          <output>
            {max === 0
              ? '唯一位置'
              : index === 0
                ? '牌堆顶部'
                : index === max
                  ? '牌堆底部'
                  : '从上往下第 ' + (index + 1) + ' 张'}
          </output>
          <IconButton
            label="向下移一张"
            disabled={index === max || busy}
            onClick={() => set(index + 1)}
          >
            <Plus />
          </IconButton>
        </div>
        {max > 0 && (
          <>
            <input
              disabled={busy}
              aria-label="放回深度"
              type="range"
              min={0}
              max={max}
              step={1}
              value={index}
              onChange={(e) => set(e.target.valueAsNumber)}
            />
            <div className="range-labels">
              <button onClick={() => set(0)} disabled={busy}>
                顶部
              </button>
              <button onClick={() => set(max)} disabled={busy}>
                底部
              </button>
            </div>
          </>
        )}
        <Action disabled={busy} onClick={() => submit(index)}>
          放回
        </Action>
      </div>
    </div>
  )
}

export function Vision({ game, mine }: { game: GameView; mine: boolean }) {
  const faces = game.vision ?? Array<null>(Math.min(game.stockSize, 3)).fill(null)
  return (
    <div className={'vision ' + (mine ? 'local' : 'away')}>
      <div className="future">
        {faces.map((card, i) => (
          <div key={i} className="foresight" style={{ animationDelay: i * 90 + 'ms' }}>
            <div className="flip" style={{ animationDelay: i * 90 + 'ms' }}>
              <CardImage id="back" className="reverse" />
              {card && <CardImage id={card} label />}
            </div>
          </div>
        ))}
      </div>
      {mine && <p className="top-of-deck">从左至右 · 牌堆顶</p>}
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
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    setNow(Date.now())
    if (!until) return
    const timer = setInterval(() => setNow(Date.now()), 80)
    return () => clearInterval(timer)
  }, [until])
  const p = game.phase
  if (p.kind !== 'reply') return null
  const time = until ? Math.max(0, Math.min(1, (until - now + offset) / REPLY_MS)) : 1
  const vetoed = p.vetoes % 2 === 1
  return (
    <div className={'reply-line ' + (vetoed ? 'vetoed' : '')}>
      <div className="played">
        {p.cards.map((id, i) => (
          <CardImage key={i} id={id} label />
        ))}
        {p.vetoes > 0 && <CardImage className="veto-card" id="veto" />}
      </div>
      <div className="response-text">
        {EFFECT_NAMES[p.action]}
        {p.vetoes > 0 && (vetoed ? ' · 已否决' : ' · 已反制')}
      </div>
      <div role="timer" aria-label="回应时间" className="timer">
        <div style={{ transform: 'scaleX(' + time + ')' }} />
      </div>
    </div>
  )
}
