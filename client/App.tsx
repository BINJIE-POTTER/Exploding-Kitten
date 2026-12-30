import { Suspense, lazy, useEffect, useState, useSyncExternalStore } from 'react'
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
import { type RoomView } from '../shared/protocol'
import { Home, Invite, Profile, EntryForm } from './Entry'
import { Guide } from './Guide'
import { Lobby } from './Lobby'
import { Settings } from './Settings'
import { Action, IconButton, Modal, Notice } from './ui'
import { myName, keep, readConfig } from './preferences'
import { session, invitedCode } from './session'
import { isMuted, roomSound, setMuted, soundFor } from './audio'
import { Play } from './game/Play'
import { SceneBoundary, Still } from './scene/Still'

const Stage = lazy(() => import('./scene/Stage'))
type Sheet = 'profile' | 'join' | 'invite' | 'settings' | 'guide' | 'menu' | 'resign' | null

function Pause({ room, offset, offline }: { room: RoomView | null; offset: number; offline: boolean }) {
  const [now, setNow] = useState(Date.now)
  const [leaving, confirm] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 400)
    return () => clearInterval(timer)
  }, [])
  const until = room?.reconnectBy
  return (
    <div className="pause" role="status">
      <div>
        <div className="pulse-eye" />
        <h2>{offline ? '正在重连' : '等待对方回来'}</h2>
        {until && !offline && (
          <p>牌局已暂停 · {Math.max(0, Math.ceil((until - now + offset) / 1000))} 秒</p>
        )}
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
  const frame = useSyncExternalStore(session.subscribe, session.snapshot)
  const { room, status, cue, notice, pending } = frame
  const game = room?.game
  const inMatch = !!game && game.phase.kind !== 'over'
  const [name, setName] = useState(myName)
  const [config, setConfig] = useState(readConfig)
  const [muted, mute] = useState(isMuted)
  const [sheet, open] = useState<Sheet>(() => (invitedCode && status === 'home' ? 'join' : null))
  const [code, setCode] = useState(invitedCode)
  const [finish, setFinish] = useState(false)
  const busy = pending || status === 'joining' || status === 'reconnecting'
  const showGame = !!game && (inMatch || !finish)
  const mode = showGame ? 'match' : room ? 'lobby' : 'home'
  const rival = room?.players[other(room.me)]
  const paused = status === 'reconnecting' || (!!room?.reconnectBy && inMatch)
  const reaction =
    game?.phase.kind === 'reply' && room && game.phase.responder === room.me ? room.revision : null
  const close = () => {
    open(null)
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
    if (cue) soundFor(cue)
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
  useEffect(() => {
    if (room || !invitedCode) open(null)
  }, [room?.code, room?.round])
  useEffect(() => {
    if (rival) open((s) => (s === 'invite' ? null : s))
  }, [rival?.name])
  useEffect(() => {
    if (reaction || paused) open(null)
  }, [reaction, paused])
  useEffect(() => {
    if (!game || inMatch) {
      setFinish(false)
      return
    }
    open(null)
    const ms =
      game.phase.kind === 'over' &&
      game.phase.reason === 'explosion' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 1750
        : 180
    const timer = setTimeout(() => setFinish(true), ms)
    return () => clearTimeout(timer)
  }, [game?.phase.kind])
  return (
    <div className={'app ' + mode + '-mode'}>
      <SceneBoundary mode={mode}>
        <Suspense fallback={<Still mode={mode} />}>
          <Stage mode={mode} room={room} cue={cue} />
        </Suspense>
      </SceneBoundary>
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
            <IconButton label="牌局菜单" onClick={() => open('menu')}>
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
          blocked={busy || !!sheet || paused}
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
      {(sheet === 'profile' || sheet === 'join') && !room && (
        <EntryForm
          name={name}
          code={sheet === 'join' ? code : undefined}
          close={close}
          working={busy}
          error={notice}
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
            <button onClick={() => open('guide')}>
              <BookOpen />
              玩法
            </button>
            <button onClick={() => open('settings')}>
              <SlidersHorizontal />
              本局牌组
            </button>
            <button className="danger-ink" onClick={() => open('resign')}>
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
