import {
  type ComponentType,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  BookOpen,
  Ellipsis,
  LogOut,
  Settings2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { other, type Config } from '../shared/cards'
import { isLive, RECONNECT_MS, type RoomView } from '../shared/protocol'
import { useCountdown } from './countdown'
import { Home, Invite, Profile, EntryForm } from './Entry'
import { Guide } from './Guide'
import { Lobby } from './Lobby'
import { Settings } from './Settings'
import { Action, IconButton, Modal, Notice, dismissModal, reopenModal } from './ui'
import { myName, keep, readConfig } from './preferences'
import { session, invitedCode } from './session'
import { isMuted, roomSound, setMuted, soundFor, warmAudio } from './audio'
import { Play } from './game/Play'
import { usePlayback } from './game/playback'
import { prepareArtwork } from './assets'
import { SceneBoundary, loadStill } from './scene/Still'
import type { StageProps } from './scene/Stage'
import type { TableLight } from './scene/layout'

const Stage = lazy<ComponentType<StageProps>>(async () => {
  const [scene] = await Promise.all([
    typeof WebGL2RenderingContext === 'undefined'
      ? loadStill()
      : import('./scene/Stage').catch(loadStill),
    prepareArtwork(),
    Promise.resolve().then(warmAudio),
  ])
  return scene
})
type Sheet = 'profile' | 'join' | 'invite' | 'settings' | 'guide' | 'menu' | 'resign' | null

function Pause({ room, offset, offline }: { room: RoomView | null; offset: number; offline: boolean }) {
  const [leaving, confirm] = useState(false)
  const until = !offline && room?.reconnectBy ? room.reconnectBy + offset : null
  const seconds = useCountdown(until, RECONNECT_MS)
  return (
    <div className="pause" role="status">
      <div>
        <div className="pulse-eye" />
        <h2>{offline ? '正在重连' : '等待对方回来'}</h2>
        {until !== null && <p>牌局已暂停 · {seconds} 秒</p>}
        {offline && !leaving && (
          <button className="text-btn" onClick={session.reconnect}>
            重新连接
          </button>
        )}
        {leaving && (
          <button className="text-btn" onClick={() => confirm(false)}>
            继续等待
          </button>
        )}
        <button
          className="text-btn"
          onClick={() => {
            if (!leaving && (!room || room.game?.phase.kind !== 'over')) return confirm(true)
            if (offline) session.home()
            else session.send({ type: 'leave' })
          }}
        >
          {leaving ? '确认离开并放弃座位' : '离开房间'}
        </button>
      </div>
    </div>
  )
}

export default function App() {
  const root = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setReady(true), [])
  useLayoutEffect(() => {
    if (ready) document.getElementById('boot')?.remove()
  }, [ready])
  const frame = useSyncExternalStore(session.subscribe, session.snapshot)
  const { clips, animating, exploding, fanSize } = usePlayback(frame, root, ready)
  const { room, status, notice, pending } = frame
  const cue = frame.cue ?? clips.at(-1)?.cue
  const game = room?.game
  const inMatch = isLive(game)
  const [name, setName] = useState(myName)
  const [config, setConfig] = useState(readConfig)
  const [muted, mute] = useState(isMuted)
  const [sheet, setSheet] = useState<Sheet>(() => (invitedCode && status === 'home' ? 'join' : null))
  const [closing, freeze] = useState<{ working: boolean; error?: string }>()
  const open = (next: Sheet) => {
    if (next && next === sheet && closing) reopenModal(root.current)
    freeze(undefined)
    setSheet(next)
  }
  const menuSize = useRef<DOMRect | undefined>(undefined)
  const fromMenu = (next: 'guide' | 'settings' | 'resign') => {
    menuSize.current = root.current?.querySelector('.plate-menu .paper-skin')?.getBoundingClientRect()
    open(next)
  }
  useLayoutEffect(() => {
    // Reuse the previous sheet's footprint instead of exposing the table
    // between the native menu closing and its replacement opening.
    const before = menuSize.current
    if (!before) return
    menuSize.current = undefined
    const dialog = root.current?.querySelector<HTMLDialogElement>('.modal[open]')
    if (!dialog) return
    const after = dialog.getBoundingClientRect()
    dialog.style.setProperty('--from-x', String(before.width / after.width))
    dialog.style.setProperty('--from-y', String(before.height / after.height))
    dialog.dataset.replacing = 'true'
  }, [sheet])
  const [code, setCode] = useState(invitedCode)
  const lightRef = useRef<((value: TableLight) => void) | null>(null)
  const setTableLight = useCallback((value: TableLight) => lightRef.current?.(value), [])
  const busy = pending || status === 'joining' || status === 'reconnecting'
  const showGame = !!game && (inMatch || exploding)
  const mode = showGame ? 'match' : room ? 'lobby' : 'home'
  const rival = room?.players[other(room.me)]
  const paused = status === 'reconnecting' || (!!room?.reconnectBy && inMatch)
  const reaction =
    game?.phase.kind === 'reply' && room && game.phase.responder === room.me ? room.revision : null
  const dismiss = () => {
    if (closing) return
    freeze({ working: busy || (sheet === 'join' && !!room), error: notice })
    dismissModal(root.current, () => open(null))
  }
  const close = () => {
    dismiss()
    if (!room) session.home()
  }
  const leave = () => session.send({ type: 'leave' })
  const configure = (value: Config) => {
    if (room) session.send({ type: 'configure', config: value })
    else {
      setConfig(value)
      keep('config', JSON.stringify(value))
    }
    close()
  }
  const audio = (
    <IconButton
      label={muted ? '开启音效' : '关闭音效'}
      onClick={() => {
        setMuted(!muted)
        mute(!muted)
      }}
    >
      {muted ? <VolumeX /> : <Volume2 />}
    </IconButton>
  )
  const rules = (
    <IconButton label="玩法" onClick={() => open('guide')}>
      <BookOpen />
    </IconButton>
  )

  useEffect(() => {
    if (cue) soundFor(cue, game?.stockSize)
  }, [cue])
  useEffect(() => {
    roomSound(inMatch && !paused)
    return () => roomSound(false)
  }, [inMatch, paused])
  const hostConfig = room && room.me === room.host ? JSON.stringify(room.config) : null
  useEffect(() => {
    if (hostConfig && room) {
      setConfig(room.config)
      keep('config', hostConfig)
    }
  }, [hostConfig])
  useLayoutEffect(() => {
    if (room && sheet === 'join') dismiss()
    else if (room || !invitedCode) open(null)
  }, [room?.code, room?.round])
  useLayoutEffect(() => {
    if (rival && sheet === 'invite') dismiss()
  }, [rival?.name])
  useEffect(() => {
    if (reaction || paused) open(null)
  }, [reaction, paused])
  useLayoutEffect(() => {
    if (game?.phase.kind === 'over' && sheet) dismiss()
  }, [game?.phase.kind])
  const scene = (
    <SceneBoundary mode={mode} onReady={onReady}>
      <Suspense fallback={null}>
        <Stage
          mode={mode}
          fanSize={fanSize}
          room={room}
          cue={cue}
          lightRef={lightRef}
          onReady={onReady}
          covered={(!!sheet && !closing) || paused}
        />
      </Suspense>
    </SceneBoundary>
  )
  const className = 'app ' + mode + '-mode'
  // Do not mount controls or an auto-focused invite over a half-drawn scene.
  if (!ready)
    return (
      <div ref={root} className={className} aria-busy="true">
        {scene}
      </div>
    )
  return (
    <div ref={root} className={className}>
      {scene}
      <div className="shade" aria-hidden="true" />
      <header className="topbar">
        {!room ? (
          <Profile name={name} edit={() => open('profile')} />
        ) : showGame ? (
          <span className="opponent">
            <i className={inMatch && game?.turn !== room.me ? 'lit' : ''} />
            {rival?.name ?? '对手'}
          </span>
        ) : (
          <span className="small-title">夜局</span>
        )}
        <div className="tools">
          {audio}
          {showGame ? (
            <IconButton label="牌局菜单" disabled={!inMatch} onClick={() => open('menu')}>
              <Ellipsis />
            </IconButton>
          ) : (
            <>
              {rules}
              {!room && (
                <IconButton label="房间设置" onClick={() => open('settings')}>
                  <Settings2 />
                </IconButton>
              )}
            </>
          )}
        </div>
      </header>
      {!room ? (
        <Home
          disabled={busy}
          join={() => {
            setCode('')
            open('join')
          }}
          create={(practice) => {
            keep('name', name)
            session.open({ type: 'create', name, practice, config })
          }}
        />
      ) : showGame && game ? (
        <Play
          key={room.round}
          room={room}
          game={game}
          blocked={busy || (!!sheet && !closing) || paused}
          animating={animating}
          fanSize={fanSize}
          clips={clips}
          onTableLight={setTableLight}
          cue={cue}
          offset={frame.offset}
          guide={() => open('guide')}
        />
      ) : (
        <Lobby
          room={room}
          busy={busy}
          settings={() => open('settings')}
          invite={() => open('invite')}
          leave={leave}
        />
      )}
      {(sheet === 'profile' || sheet === 'join') && (
        <EntryForm
          key={sheet}
          name={name}
          code={sheet === 'join' ? code : undefined}
          close={close}
          working={closing?.working ?? busy}
          error={closing ? closing.error : notice}
          clearError={session.clear}
          onSave={(nick, id) => {
            setName(nick)
            keep('name', nick)
            if (sheet === 'profile') close()
            else session.open({ type: 'join', code: id, name: nick })
          }}
        />
      )}
      {sheet === 'invite' && room && <Invite code={room.code} close={close} />}
      {sheet === 'settings' && (
        <Settings
          config={room?.config ?? config}
          onClose={close}
          onSave={!inMatch && (!room || room.me === room.host) ? configure : undefined}
        />
      )}
      {sheet === 'guide' && <Guide close={close} />}
      {sheet === 'menu' && room && (
        <Modal title="牌局" onClose={close} variant="plate-menu">
          <div className="scroll-panel">
            <p className="fine">
              {rival?.bot ? '单人练习' : '房间 ' + room.code} · 第 {room.round} 局
            </p>
            <button onClick={() => fromMenu('guide')}>
              <BookOpen />
              玩法
            </button>
            <button onClick={() => fromMenu('settings')}>
              <SlidersHorizontal />
              本局牌组
            </button>
            <button className="danger-ink" onClick={() => fromMenu('resign')}>
              <LogOut />
              认输
            </button>
          </div>
        </Modal>
      )}
      {sheet === 'resign' && (
        <Modal title="确定认输？" onClose={close} variant="confirm">
          <div className="scroll-panel">
            <Action onClick={close}>继续游戏</Action>
            <Action
              tone="rust"
              disabled={busy}
              onClick={() => {
                session.send({ type: 'move', move: { type: 'resign' } })
                close()
              }}
            >
              确认认输
            </Action>
          </div>
        </Modal>
      )}
      {paused && <Pause room={room} offset={frame.offset} offline={status === 'reconnecting'} />}
      {notice && !sheet && <Notice message={notice} clear={session.clear} />}
      {status === 'joining' && !sheet && (
        <div role="status" className="joining">
          <span className="pulse-eye" />
          入座中
        </div>
      )}
    </div>
  )
}
