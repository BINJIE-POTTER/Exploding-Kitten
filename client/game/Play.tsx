import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type PointerEvent,
} from 'react'
import { BookOpen, ChevronLeft, ChevronRight, Undo2, X } from 'lucide-react'
import { EFFECT_NAMES, TITLES, effectOf, type InHand } from '../../shared/cards'
import { type Cue, type GameView, type Move, type RoomView } from '../../shared/protocol'
import { CardImage } from '../art'
import { tapSound } from '../audio'
import { session } from '../session'
import { tableMarks, type TableLight } from '../scene/layout'
import { Action, IconButton, dismissModal, reopenModal } from '../ui'
import { Discard, ReplyLine, Vision } from './Choices'
import { PlaceBomb } from './PlaceBomb'
import { Rack } from './Rack'
import {
  PAGE_SIZE,
  combinationHint,
  openSlots,
  invalidReason,
  selectNext,
  stacks,
  type RackKind,
  type Stack,
} from './select'
import { useMeasured } from './measure'
import { Motion } from './Motion'
import { transfers, type Clip } from './playback'
import { cardPosition } from './Flight'
import { BOMB_REVEAL_MS, SHUFFLE_MS, TAKE_MS } from './timing'

const noSelection: InHand[] = []

interface Props {
  game: GameView
  room: RoomView
  blocked: boolean
  animating: boolean
  fanSize: number
  clips: Clip[]
  offset: number
  cue?: Cue
  onTableLight: (light: TableLight) => void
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

const StillFan = memo(function StillFan({ amount }: { amount: number }) {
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
})

export function Play({
  game,
  room,
  cue,
  blocked,
  clips,
  animating,
  fanSize,
  offset,
  guide,
  onTableLight,
}: Props) {
  const { ref, width, height } = useMeasured<HTMLElement>()
  const { hand, phase, rivalSize, stockSize, pile, turn } = game
  const mine = turn === room.me
  const type = phase.kind
  const attacked = mine && game.owed > 0 && type !== 'over'
  const responding = phase.kind === 'reply' && phase.responder === room.me
  const danger = type === 'danger' && mine
  const waitingForDefuse = !mine && (type === 'danger' || type === 'place')
  const active = mine && type === 'turn'
  const mode: RackKind =
    mine && (type === 'blind' || type === 'name' || type === 'recover') ? type : 'hand'
  const taking = mode !== 'hand'
  const [preview, setPreview] = useState<ReturnType<typeof cardPosition>>()
  const { received, departed, returning, gathering } = useMemo(
    () => transfers(clips, room, cue, preview),
    [clips, room, cue, preview],
  )
  // Keep only the previous reveal while its cards are being collected.
  // The next move may already have changed the turn and stock.
  const lastVision = useRef<GameView | null>(null)
  useLayoutEffect(() => {
    if (type === 'vision') lastVision.current = game
    else if (!gathering) lastVision.current = null
  }, [game, gathering, type])
  const vision = type === 'vision' ? game : gathering ? lastVision.current : null
  const placing = mine && type === 'place'
  const [picked, select] = useState(noSelection)
  const [target, pickTarget] = useState(-1)
  const [peek, setPeek] = useState(false)
  const [page, setPage] = useState(0)
  const [browsing, showPile] = useState<'open' | 'closing' | null>(null)
  const [notice, setNotice] = useState<{ message: string } | null>(null)
  const busy = blocked || (animating && cue?.kind !== 'seen') || browsing === 'open'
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
  const handStacks = useMemo(() => stacks(game, 'hand', room.config, 0), [game, room.config])
  const choices = useMemo(
    () => (taking ? stacks(game, mode, room.config, page) : []),
    [game, mode, taking, room.config, page],
  )
  const effect = effectOf(picked, rivalSize)
  // Temporary input locks (inspection, pending commands and menus) do
  // not change whose turn it is. Keep the resting light stable.
  const stockReady = active && !picked.length
  const canDraw = stockReady && !locked
  const canInspect =
    !locked &&
    !taking &&
    !picked.length &&
    !placing &&
    (type === 'turn' || type === 'place' || type === 'blind' || type === 'name' || type === 'recover')
  const [focus, setFocus] = useState<TableLight['focus']>(null)
  const lit = (focus === 'stock' ? canDraw : canInspect) ? focus : null
  useEffect(() => {
    const release = () => setFocus(null)
    window.addEventListener('blur', release)
    document.addEventListener('visibilitychange', release)
    return () => {
      window.removeEventListener('blur', release)
      document.removeEventListener('visibilitychange', release)
    }
  }, [])
  useLayoutEffect(() => {
    onTableLight({ ready: stockReady, focus: lit })
  }, [stockReady, lit, onTableLight])
  const illuminate = (target: 'stock' | 'pile') => ({
    onPointerEnter: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType !== 'touch') setFocus(target)
    },
    onPointerLeave: () => setFocus(null),
    onPointerCancel: () => setFocus(null),
    onFocus: (event: FocusEvent<HTMLButtonElement>) => {
      if (event.currentTarget.matches(':focus-visible')) setFocus(target)
    },
    onBlur: () => setFocus(null),
    'data-lit': lit === target || undefined,
  })
  const result = choices.find((s) => s.index === target)
  const marks = tableMarks(width || innerWidth, height || innerHeight, stockSize)
  const style = {
    '--deck-x': marks.deck.x + 'px',
    '--deck-y': marks.deck.y + 'px',
    '--pile-x': marks.pile.x + 'px',
    '--pile-y': marks.pile.y + 'px',
    '--stack-width': marks.cardWidth + 'px',
    '--table-y': marks.center.y + 'px',
    '--rival-y': marks.cat.y + 'px',
    '--shuffle-time': SHUFFLE_MS + 'ms',
    '--take-delay': TAKE_MS * 0.34 + 'ms',
    '--bomb-delay':
      cue?.kind === 'danger' || cue?.kind === 'explosion' ? BOMB_REVEAL_MS + 'ms' : undefined,
  } as CSSProperties

  const clear = () => {
    select(noSelection)
    pickTarget(-1)
    setNotice(null)
  }
  useLayoutEffect(() => {
    clear()
    setPage(0)
    setPeek(false)
    showPile(null)
  }, [stamp])
  useLayoutEffect(() => {
    if (cue?.kind !== 'taken') return
    // A failed request or a card that just left our hand has no face to light.
    const name = TITLES[cue.card]
    if (cue.miss) setNotice({ message: '点名' + name + '，落空' })
    else if (cue.by !== room.me)
      setNotice({ message: (cue.how === 'recover' ? '对方取回了' : '对方抽走了') + '「' + name + '」' })
  }, [cue, room.me])
  useEffect(() => {
    if (blocked) showPile(null)
  }, [blocked])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 2200)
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
  // Use the same legal continuations for the light and the actual tap.
  // A moving pointer does not change any game rules.
  const moves = useMemo(() => {
    const next = new Map<InHand, InHand[]>()
    if (danger || responding) {
      const card = danger ? 'defuse' : 'veto'
      next.set(card, picked[0] === card ? noSelection : [card])
    }
    if (active) {
      for (const { face } of handStacks) {
        if (face === 'back') continue
        const outcome = selectNext(hand, picked, face, rivalSize)
        if (outcome) next.set(face, outcome)
      }
    }
    return next
  }, [active, danger, responding, handStacks, hand, picked, rivalSize])
  const choose = (item: Stack) => {
    if (busy) return
    setNotice(null)
    if (taking) {
      pickTarget(item.index)
      tapSound()
      return
    }
    const id = item.face
    if (id === 'back') return
    const next = moves.get(id)
    if (!next) {
      if (active) setNotice({ message: invalidReason(hand, picked, id, rivalSize) })
      return
    }
    select(next)
    tapSound()
  }
  const take = () => {
    if (!result) return
    if (mode === 'blind') {
      const board = ref.current!
      const back = board.querySelector('.take-center img')
      setPreview(back ? cardPosition(back, board) : undefined)
      send({ type: 'blind', index: result.index })
    }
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
  const missing = openSlots(hand, picked, rivalSize)
  const comboHint = showSelection ? combinationHint(hand, picked, rivalSize, missing) : ''
  const prompt =
    mode === 'blind' ? '选一张对方的牌' : mode === 'name' ? '选你想要的牌' : '从弃牌堆选一张'
  const title = active
    ? '你的回合'
    : responding
      ? '你的回应'
      : taking
        ? prompt
        : danger
          ? '请拆解炸弹'
          : placing
            ? '把炸弹放回牌堆'
            : mine && type === 'vision'
              ? '查看牌堆顶'
              : waitLabel(game)

  function controls() {
    if (placing || type === 'over') return null
    if (responding)
      return (
        <>
          <Action data-ready disabled={locked} onClick={() => send({ type: 'veto' })}>
            {TITLES.veto}
          </Action>
          <Action tone="ink" data-ready disabled={locked} onClick={() => send({ type: 'pass' })}>
            继续
          </Action>
        </>
      )
    if (danger)
      return (
        <Action data-ready disabled={locked} onClick={() => send({ type: 'defuse' })}>
          拆解
        </Action>
      )
    if (mine && type === 'vision')
      return (
        <Action data-ready disabled={locked} onClick={() => send({ type: 'seen' })}>
          收好
        </Action>
      )
    if (taking)
      return (
        <>
          <Action data-ready={!!result || undefined} disabled={locked || !result} onClick={take}>
            {EFFECT_NAMES[mode]}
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
        <Action
          disabled={locked || (!effect && !!picked.length)}
          data-ready={!!effect || !picked.length || undefined}
          onClick={submit}
        >
          {label}
        </Action>
        {picked.length > 1 && (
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
        {attacked && `，你被攻击了，还剩 ${game.owed} 个回合`}
        {received && '，入手' + TITLES[received.face]}
      </span>
      {mode !== 'blind' && fanSize > 0 && <StillFan amount={fanSize} />}
      <div className="table-shade" />
      <div className="attack-glow" data-active={attacked || undefined} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <button
        className="hit stock"
        data-ready={stockReady || undefined}
        {...illuminate('stock')}
        aria-label="从牌堆摸牌"
        aria-description={`剩余 ${stockSize} 张`}
        disabled={!canDraw}
        onClick={() => send({ type: 'draw' })}
      >
        {stockSize > 0 && <CardImage id="back" className="stock-fallback" />}
      </button>
      <button
        className="hit pile"
        {...illuminate('pile')}
        aria-label="查看共享弃牌堆"
        aria-description={`共 ${pile.length} 张`}
        disabled={!canInspect}
        onClick={() => {
          if (browsing === 'closing') reopenModal(ref.current)
          showPile('open')
        }}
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
        <div
          className="selection"
          role="group"
          aria-label="已选牌"
          style={{ '--slots': picked.length + missing } as CSSProperties}
        >
          {picked.map((id, i) => (
            <button
              type="button"
              key={picked.indexOf(id) === i ? id : id + i}
              style={{ '--slot': i } as CSSProperties}
              aria-label={'退回' + TITLES[id]}
              disabled={locked}
              onClick={() => select((prev) => prev.filter((_, k) => k !== i))}
            >
              <CardImage id={id} />
            </button>
          ))}
          {Array.from({ length: missing }, (_, i) => (
            <i key={i} style={{ '--slot': picked.length + i } as CSSProperties} />
          ))}
          {comboHint && (
            <p className="combo-hint" role="status">
              {comboHint}
            </p>
          )}
        </div>
      )}
      {type === 'reply' && <ReplyLine game={game} until={room.replyBy} offset={offset} />}
      {vision && (
        <Vision
          game={vision}
          mine={vision.turn === room.me}
          gathering={type !== 'vision'}
          revision={type === 'vision' ? room.revision : gathering?.revision}
        />
      )}
      {type === 'danger' && (
        <div className="threat">
          <CardImage id="bomb" />
          <i />
        </div>
      )}
      {taking && (
        <div className="take-center">
          {result ? <CardImage id={result.face} /> : <span>{prompt}</span>}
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
      {/* Keep the original hand and its decoded prints mounted under a
          choice. Only the selectable row of backs or names changes. */}
      <Rack
        mode="hand"
        stamp={stamp}
        stacks={handStacks}
        stowed={placing || taking}
        selectedIndex={-1}
        picked={picked}
        moves={moves}
        choose={choose}
        blocked={busy || placing || taking || type === 'vision' || waitingForDefuse}
        onPreview={setPeek}
        start={animating && cue?.kind === 'start'}
        received={received}
        departed={departed}
      />
      {taking && (
        <Rack
          key={mode}
          mode={mode}
          stamp={stamp + '/' + page}
          stacks={choices}
          selectedIndex={target}
          picked={picked}
          choose={choose}
          blocked={busy}
          onPreview={setPeek}
          start={false}
        />
      )}
      {notice && !peek && (
        <div className={departed ? 'tip taken-tip' : 'tip'} role="status">
          {notice.message}
        </div>
      )}
      <div className="turn-controls">{controls()}</div>
      {(placing || returning) && (
        <PlaceBomb
          max={returning ? returning.stock - 1 : stockSize}
          busy={locked}
          returning={!!returning}
          submit={(index) => send({ type: 'place', index })}
        />
      )}
      {clips.map((clip) => (
        <Motion key={clip.revision} {...clip} mine={clip.cue.by === room.me} />
      ))}
      {browsing && (
        <Discard
          pile={pile}
          close={() => {
            showPile('closing')
            dismissModal(ref.current, () => showPile(null))
          }}
        />
      )}
    </main>
  )
}
