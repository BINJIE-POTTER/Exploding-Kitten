import type { ClientMessage, Command, Cue, Greeting, RoomView, ServerMessage } from '../shared/protocol'
import { get, keep } from './preferences'

type Link = 'home' | 'joining' | 'live' | 'reconnecting'
export type Frame = {
  status: Link
  room: RoomView | null
  offset: number
  cue?: Cue
  notice?: string
  pending: boolean
}

const empty: Frame = { status: 'home', room: null, offset: 0, pending: false }
export const invitedCode = new URL(location.href).searchParams.get('room')?.trim().toUpperCase() ?? ''
const tokenKey = (code: string) => 'seat.' + code

function address(code?: string) {
  const url = new URL(location.href)
  if (code) url.searchParams.set('room', code)
  else url.searchParams.delete('room')
  history.replaceState(null, '', url)
}

// Only one command is outstanding at a time. Reconnection always obtains an
// authoritative snapshot before deciding whether an intent is still current.
class Session {
  private frame = empty
  private listeners = new Set<() => void>()
  private socket: WebSocket | null = null
  private seat?: Extract<Greeting, { type: 'resume' }>
  private sequence = 0
  private inflight?: Extract<ClientMessage, { type: 'command' }>
  private timer?: number
  private watchdog?: number
  private attempt = 0
  private suspended = false

  constructor() {
    const token = invitedCode && get(tokenKey(invitedCode), true)
    if (token) {
      this.seat = { type: 'resume', token, code: invitedCode }
      this.open(this.seat)
    }
    window.addEventListener('pagehide', () => {
      this.suspended = true
      // An offline event may already have queued a retry. Reclaiming the
      // seat from a suspended page would restart the other player's clock.
      clearTimeout(this.timer)
      clearTimeout(this.watchdog)
      this.socket?.close()
    })
    window.addEventListener('offline', () => {
      if (this.socket) this.lost()
    })
    const wake = () => {
      if (this.suspended) return
      if (this.seat && (!this.socket || this.socket.readyState >= WebSocket.CLOSING)) this.reconnect()
    }
    window.addEventListener('pageshow', () => {
      this.suspended = false
      wake()
    })
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) wake()
    })
  }

  subscribe = (notify: () => void) => {
    this.listeners.add(notify)
    return () => {
      this.listeners.delete(notify)
    }
  }
  snapshot = () => this.frame
  private set(frame: Frame) {
    this.frame = frame
    this.listeners.forEach((fn) => fn())
  }
  private release() {
    clearTimeout(this.timer)
    clearTimeout(this.watchdog)
    const ws = this.socket
    this.socket = null
    ws?.close()
  }
  home = (notice?: string) => {
    this.release()
    if (this.seat) keep(tokenKey(this.seat.code), null, true)
    this.seat = undefined
    this.inflight = undefined
    this.attempt = 0
    address()
    this.set({ ...empty, notice })
  }
  clear = () => this.set({ ...this.frame, notice: undefined })
  reconnect = () => {
    if (this.seat) this.open(this.seat)
  }
  private retry() {
    if (!this.seat) return this.home('没能连上牌桌，请检查网络后重试')
    this.set({ ...this.frame, status: 'reconnecting' })
    if (this.suspended) return
    const wait = Math.min(5600, 400 * 2 ** this.attempt++) + Math.random() * 250
    this.timer = window.setTimeout(this.reconnect, wait)
  }
  private lost = () => {
    this.release()
    this.retry()
  }

  open = (hello: Greeting) => {
    this.release()
    this.set({
      ...this.frame,
      notice: undefined,
      status: hello.type === 'resume' ? 'reconnecting' : 'joining',
    })
    const ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/live',
    )
    this.socket = ws
    this.watchdog = window.setTimeout(this.lost, 9_000)
    ws.onopen = () => {
      if (this.socket === ws) ws.send(JSON.stringify(hello))
    }
    ws.onclose = () => {
      if (this.socket !== ws) return
      this.lost()
    }
    ws.onmessage = (event) => {
      if (this.socket !== ws) return
      const message: ServerMessage = JSON.parse(event.data)
      if (message.type === 'left')
        return this.home(message.replacement ? '该座位已在另一页打开' : undefined)
      if (message.type === 'error') {
        if (message.code === 'busy' && hello.type === 'resume' && this.frame.status === 'reconnecting')
          return this.lost()
        if (!message.room && !this.frame.room) return this.home(message.message)
        if (message.code === 'gone') return this.home(message.message)
        if (!message.room && hello.type === 'resume' && this.frame.status === 'reconnecting') {
          this.release()
          return this.retry()
        }
        clearTimeout(this.watchdog)
        this.inflight = undefined
        return this.set({
          ...this.frame,
          room: message.room ?? this.frame.room,
          pending: false,
          notice: message.message,
        })
      }
      const { room } = message
      const frame: Frame = { room, status: 'live', offset: Date.now() - room.now, pending: false }
      if (message.type === 'welcome') {
        clearTimeout(this.watchdog)
        const returning = !!this.seat
        this.attempt = 0
        this.seat = { type: 'resume', token: message.token, code: room.code }
        keep(tokenKey(room.code), message.token, true)
        address(room.code)
        if (!returning && room.game) frame.cue = { kind: 'start', by: room.game.turn }
        const old = this.inflight
        this.inflight = undefined
        this.set(frame)
        if (old) {
          if (old.revision === room.revision || old.command.type === 'leave') this.send(old.command)
          else this.set({ ...frame, notice: '连接已恢复，牌桌已同步' })
        }
        return
      }
      if (message.ack === this.inflight?.id && message.ack !== undefined) {
        clearTimeout(this.watchdog)
        this.inflight = undefined
      }
      this.set({ ...frame, cue: message.cue, pending: !!this.inflight })
    }
  }
  send = (command: Command) => {
    const { room, status } = this.frame
    if (status !== 'live' || !room || this.inflight || this.socket?.readyState !== WebSocket.OPEN)
      return
    const message: ClientMessage = {
      type: 'command',
      command,
      id: ++this.sequence,
      revision: room.revision,
    }
    this.inflight = message
    this.set({ ...this.frame, pending: true, notice: undefined })
    this.socket.send(JSON.stringify(message))
    this.watchdog = window.setTimeout(this.lost, 7_000)
  }
}
export const session = new Session()
