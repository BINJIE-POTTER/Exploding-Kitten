import { useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, Undo2, X } from 'lucide-react'
import { EFFECT_NAMES, TITLES, effectOf, type InHand } from '../../shared/cards'
import { type Cue, type GameView, type Move, type RoomView } from '../../shared/protocol'
import { CardImage } from '../art'
import { tapSound } from '../audio'
import { session } from '../session'
import { tableMarks } from '../scene/layout'
import { Action, IconButton } from '../ui'
import { Discard, PlaceBomb, ReplyLine, Vision } from './Choices'
import { Rack } from './Rack'
import {
  PAGE_SIZE,
  openSlots,
  invalidReason,
  selectNext,
  stacks,
  type RackKind,
  type Stack,
} from './select'
import { useMeasured } from './measure'
import { Motion, lockTime } from './Motion'

interface Props {
  game: GameView
  room: RoomView
  blocked: boolean
  offset: number
  cue?: Cue
  guide: () => void
}

function waitLabel(g: GameView) {
  switch (g.phase.kind) {
    case 'turn':
      return '对方回合'
    case 'danger':
    case 'place':
      return '对方拆解中'
    case 'reply':
      return '等待回应'
    case 'vision':
      return '对方预知中'
    case 'blind':
    case 'name':
    case 'recover':
      return '对方选牌中'
    case 'over':
      return ''
  }
}
function cardLabel(how: RackKind) {
  return how === 'name' ? '点名' : how === 'blind' ? '抽一张' : '取回'
}

function StillFan({ amount }: { amount: number }) {
  const visible = Math.min(14, amount)
  return (
    <div className="still-fan" aria-hidden="true">
      {Array.from({ length: visible }, (_, i) => {
        const offset = (i - (visible - 1) * 0.5) * Math.min(0.46, 2.5 / Math.max(1, visible - 1))
        return (
          <span
            key={i}
            style={{
              transform:
                'translate(' +
                offset * 100 +
                '%, ' +
                offset * offset * 4 +
                '%) rotate(' +
                offset * 19 +
                'deg)',
            }}
          >
            <CardImage id="back" />
          </span>
        )
      })}
    </div>
  )
}

function useMotionLock(cue?: Cue) {
  const [lock, setLock] = useState(false)
  useLayoutEffect(() => {
    const ms = cue ? lockTime(cue) : 0
    if (!ms || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setLock(false)
      return
    }
    setLock(true)
    const timer = setTimeout(() => setLock(false), ms)
    return () => clearTimeout(timer)
  }, [cue])
  return lock
}

export function Play({ game, room, cue, blocked, offset, guide }: Props) {
  const { ref, width, height } = useMeasured<HTMLElement>()
  const { hand, phase, rivalSize, stockSize, pile, turn } = game
  const mine = turn === room.me
  const type = phase.kind
  const responding = phase.kind === 'reply' && phase.responder === room.me
  const danger = type === 'danger' && mine
  const active = mine && type === 'turn'
  const mode: RackKind =
    mine && (type === 'blind' || type === 'name' || type === 'recover') ? type : 'hand'
  const taking = mode !== 'hand'
  const placing = mine && type === 'place'
  const [picked, select] = useState<InHand[]>([])
  const [target, pickTarget] = useState(-1)
  const [peek, setPeek] = useState(false)
  const [page, setPage] = useState(0)
  const [browsing, showPile] = useState(false)
  const [notice, setNotice] = useState('')
  const animating = useMotionLock(cue)
  const busy = blocked || animating || browsing
  const locked = busy || peek
  const stamp = [
    room.round,
    type,
    turn,
    hand.length,
    pile.length,
    stockSize,
    rivalSize,
    phase.kind === 'reply' ? phase.vetoes : 0,
  ].join('/')
  const rack = useMemo(() => stacks(game, mode, room.config, page), [game, mode, room.config, page])
  const effect = effectOf(picked, rivalSize)
  const canDraw = active && !picked.length && !locked
  const hasVeto = hand.includes('veto')
  const result = rack.find((s) => s.index === target)
  const marks = tableMarks(width || innerWidth, height || innerHeight)
  const style = {
    '--deck-x': marks.deck.x + 'px',
    '--deck-y': marks.deck.y + 'px',
    '--pile-x': marks.pile.x + 'px',
    '--pile-y': marks.pile.y + 'px',
    '--stack-width': marks.cardWidth + 'px',
    '--table-y': marks.center.y + 'px',
    '--rival-y': marks.cat.y + 'px',
  } as CSSProperties

  const clear = () => {
    select([])
    pickTarget(-1)
    setNotice('')
  }
  useLayoutEffect(() => {
    clear()
    setPage(0)
    setPeek(false)
    showPile(false)
  }, [stamp])
  useEffect(() => {
    if (blocked) showPile(false)
  }, [blocked])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 1850)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable]'))
        return
      // WebKit otherwise interprets undo as browser history navigation.
      if (e.key === 'Backspace') e.preventDefault()
      if (locked) return
      if (e.key === 'Escape') clear()
      if (e.key === 'Backspace' && active) select((prev) => prev.slice(0, -1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [locked, active])

  const send = (move: Move) => {
    if (!locked) session.send({ type: 'move', move })
  }
  const available = (item: Stack) => {
    if (taking) return true
    const id = item.face
    if (id === 'back') return false
    if (danger) return id === 'defuse'
    if (responding) return id === 'veto'
    return active && !!selectNext(hand, picked, id, rivalSize)
  }
  const choose = (item: Stack) => {
    if (busy) return
    setNotice('')
    if (taking) {
      pickTarget(item.index)
      tapSound()
      return
    }
    const id = item.face
    if (id === 'back') return
    if (responding || danger) {
      if (available(item)) {
        select([id])
        tapSound()
      }
      return
    }
    if (!active) return
    const next = selectNext(hand, picked, id, rivalSize)
    if (!next) {
      setNotice(invalidReason(hand, picked, id, rivalSize))
      return
    }
    select(next)
    tapSound()
  }
  const take = () => {
    if (!result) return
    if (mode === 'blind') send({ type: 'blind', index: result.index })
    if ((mode === 'name' || mode === 'recover') && result.face !== 'back')
      send({ type: mode, card: result.face })
  }
  const submit = () => {
    if (!picked.length) send({ type: 'draw' })
    else if (effect) send({ type: 'play', cards: picked })
  }
  const label = effect
    ? ['blind', 'name', 'recover'].includes(effect)
      ? EFFECT_NAMES[effect]
      : '出牌'
    : picked.length
      ? '继续选牌'
      : '摸牌'
  const pileFace = pile.at(-1)
  const showSelection = active && picked.length > 0
  const prompt = mode === 'blind' ? '挑一张牌背' : mode === 'name' ? '点名索取' : '共享弃牌'
  const title = active
    ? '你的回合'
    : responding
      ? '你的回应'
      : taking
        ? prompt
        : danger
          ? '请拆解炸弹'
          : placing
            ? '秘密放回炸弹'
            : mine && type === 'vision'
              ? '查看牌堆顶'
              : waitLabel(game)

  function controls() {
    if (placing || type === 'over') return null
    if (responding)
      return (
        <>
          {hasVeto && (
            <Action disabled={locked} onClick={() => send({ type: 'veto' })}>
              {phase.kind === 'reply' && phase.vetoes ? '反否决' : '否决'}
            </Action>
          )}
          <Action
            tone={hasVeto ? 'ink' : 'gold'}
            disabled={locked}
            onClick={() => send({ type: 'pass' })}
          >
            放行
          </Action>
        </>
      )
    if (danger)
      return (
        <Action disabled={locked} onClick={() => send({ type: 'defuse' })}>
          拆解
        </Action>
      )
    if (mine && type === 'vision')
      return (
        <Action disabled={locked} onClick={() => send({ type: 'seen' })}>
          收好
        </Action>
      )
    if (taking)
      return (
        <>
          <Action disabled={locked || !result} onClick={take}>
            {cardLabel(mode)}
          </Action>
          {result && (
            <IconButton className="right-tool" disabled={locked} label="取消选择" onClick={clear}>
              <X />
            </IconButton>
          )}
        </>
      )
    if (!active)
      return (
        <span className="waiting">
          <i />
          {waitLabel(game)}
        </span>
      )
    return (
      <>
        {picked.length ? (
          <IconButton
            className="left-tool"
            label="撤回上一张"
            disabled={locked}
            onClick={() => select((p) => p.slice(0, -1))}
          >
            <Undo2 />
          </IconButton>
        ) : (
          <IconButton className="left-tool" label="查看玩法" disabled={locked} onClick={guide}>
            <BookOpen />
          </IconButton>
        )}
        <Action disabled={locked || (!effect && !!picked.length)} onClick={submit}>
          {label}
        </Action>
        {picked.length > 0 && (
          <IconButton className="right-tool" disabled={locked} label="清空选择" onClick={clear}>
            <X />
          </IconButton>
        )}
      </>
    )
  }
  return (
    <main
      className={
        'game phase-' +
        type +
        ' mode-' +
        mode +
        (peek ? ' previewing' : '') +
        (taking || showSelection ? ' choosing' : '')
      }
      ref={ref}
      style={style}
      aria-label={title}
      data-phase={type}
      data-turn={mine ? 'self' : 'rival'}
    >
      <span className="sr-only" role="status">
        {title}
      </span>
      {mode !== 'blind' && rivalSize > 0 && <StillFan amount={rivalSize} />}
      <div className="table-shade" />
      <button
        className="hit stock"
        aria-label="从牌堆摸牌"
        disabled={!canDraw}
        onClick={() => send({ type: 'draw' })}
      >
        {stockSize > 0 && <CardImage id="back" className="stock-fallback" />}
      </button>
      <button
        className="hit pile"
        aria-label="查看共享弃牌堆"
        disabled={
          locked ||
          taking ||
          !!picked.length ||
          placing ||
          type === 'reply' ||
          type === 'vision' ||
          type === 'danger' ||
          type === 'over'
        }
        onClick={() => showPile(true)}
      >
        {pileFace && <CardImage className="stock-fallback" id={pileFace} />}
      </button>
      {game.owed > 0 && type !== 'over' && !taking && (
        <div
          className={'debt ' + (mine ? 'mine' : '')}
          aria-label={(mine ? '你' : '对方') + '还需完成 ' + game.owed + ' 个回合'}
        >
          <CardImage id="attack" />
          <b>× {game.owed}</b>
        </div>
      )}
      {showSelection && (
        <div className="selection" role="group" aria-label="已选牌">
          {picked.map((id, i) => (
            <button
              type="button"
              key={id + i}
              aria-label={'退回' + TITLES[id]}
              disabled={locked}
              onClick={() => select((prev) => prev.filter((_, k) => k !== i))}
            >
              <CardImage id={id} />
            </button>
          ))}
          {Array.from({ length: openSlots(hand, picked, rivalSize) }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      )}
      {type === 'reply' && <ReplyLine game={game} until={room.replyBy} offset={offset} />}
      {type === 'vision' && <Vision game={game} mine={mine} />}
      {type === 'danger' && (
        <div className="threat">
          <CardImage id="bomb" />
          <i />
        </div>
      )}
      {taking && (
        <div className="take-center">
          {result ? <CardImage key={result.index} id={result.face} /> : <span>{prompt}</span>}
        </div>
      )}
      {mode === 'blind' && rivalSize > PAGE_SIZE && (
        <div className="arrows">
          <IconButton
            label="上一组牌背"
            disabled={page === 0 || locked}
            onClick={() => {
              setPage(page - 1)
              clear()
            }}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            label="下一组牌背"
            disabled={(page + 1) * PAGE_SIZE >= rivalSize || locked}
            onClick={() => {
              setPage(page + 1)
              clear()
            }}
          >
            <ChevronRight />
          </IconButton>
        </div>
      )}
      {!placing && type !== 'over' && (
        <Rack
          mode={mode}
          stamp={stamp + '/' + page}
          stacks={rack}
          selectedIndex={target}
          picked={picked}
          active={available}
          choose={choose}
          blocked={busy || type === 'vision'}
          onPreview={setPeek}
          start={cue?.kind === 'start'}
        />
      )}
      {notice && (
        <div className="tip" role="status">
          {notice}
        </div>
      )}
      <div className="turn-controls">{controls()}</div>
      {placing && (
        <PlaceBomb max={stockSize} busy={locked} submit={(index) => send({ type: 'place', index })} />
      )}
      {cue && <Motion key={room.revision} cue={cue} mine={cue.by === room.me} />}
      {browsing && <Discard pile={pile} close={() => showPile(false)} />}
    </main>
  )
}
