import { randomBytes, randomInt } from 'node:crypto'
import { configError, other, type Config, type Pair, type Seat } from '../shared/cards'
import {
  actor,
  isLive,
  CODE_ALPHABET,
  RECONNECT_MS,
  REPLY_MS,
  ROOM_LENGTH,
  type ClientMessage,
  type Cue,
  type Move,
  type PlayerView,
  type RoomView,
  type ServerMessage,
} from '../shared/protocol'
import { advance, deal, finish, project, publicCue, requireRule, RuleError, type Match } from './game'
import { Rival } from './bot'

export interface Peer {
  send(message: ServerMessage): void
  close(): void
}
type Player = {
  name: string
  peer: Peer | null
  token: string
  ready: boolean
  awayUntil: number | null
  bot: boolean
}

function player(name: string, peer: Peer | null): Player {
  return {
    name,
    peer,
    ready: !peer,
    bot: !peer,
    token: randomBytes(32).toString('base64url'),
    awayUntil: null,
  }
}
function summary(p: Player | null): PlayerView | null {
  return p && { name: p.name, ready: p.ready, online: p.awayUntil === null, bot: p.bot }
}
const seats = [0, 1] as const
type Request = Extract<ClientMessage, { type: 'command' }>
type Attachment = { room: Room; seat: Seat }

class Room {
  players: Pair<Player | null> = [null, null]
  host: Seat = 0
  revision = 0
  // A concurrent "ready" from the second phone may reference the previous
  // revision, but may never accept a different deck or a different round.
  readySince: Pair<number> = [0, 0]
  round = 0
  first: Seat = 0
  match: Match | null = null
  bot?: Rival
  replyBy: number | null = null
  private replyLeft = 0
  botAt: number | null = null

  constructor(
    readonly code: string,
    public config: Config,
  ) {}

  get playing() {
    return isLive(this.match)
  }
  get paused() {
    return this.players.some((p) => p?.awayUntil != null)
  }

  view(me: Seat, now: number): RoomView {
    const [a, b] = this.players
    return {
      code: this.code,
      revision: this.revision,
      me,
      host: this.host,
      round: this.round,
      config: this.config,
      players: [summary(a), summary(b)],
      game: this.match ? project(this.match, me) : null,
      now,
      replyBy: this.replyBy,
      reconnectBy: a?.awayUntil ?? b?.awayUntil ?? null,
    }
  }

  publish(now: number, cue?: Cue, ack?: { seat: Seat; id: number }, welcome?: Seat) {
    this.revision++
    for (const i of seats) {
      const p = this.players[i]
      if (!p?.peer) continue
      const room = this.view(i, now)
      if (welcome === i) p.peer.send({ type: 'welcome', token: p.token, room })
      else
        p.peer.send({
          type: 'state',
          room,
          cue: publicCue(cue, i),
          ack: ack?.seat === i ? ack.id : undefined,
        })
    }
  }

  resetReady() {
    this.readySince.fill(this.revision + 1)
    for (const p of this.players) if (p) p.ready = p.bot
  }

  private planBot(now: number) {
    const g = this.match
    this.botAt =
      this.bot && g && this.playing && !this.paused && actor(g) === 1
        ? now + (g.phase.kind === 'reply' ? 920 : g.phase.kind === 'vision' ? 1700 : 1330)
        : null
  }
  pause(now: number) {
    if (this.replyBy !== null) this.replyLeft = Math.max(0, this.replyBy - now)
    this.replyBy = this.botAt = null
  }
  resume(now: number) {
    if (this.paused) return
    if (this.match?.phase.kind === 'reply') this.replyBy = now + this.replyLeft
    this.planBot(now)
  }
  begin(now: number, dealer: typeof deal): Cue {
    this.first = this.round ? other(this.first) : (randomInt(2) as Seat)
    this.round++
    this.resetReady()
    this.match = dealer(this.config, this.first)
    if (this.players[1]?.bot) this.bot = new Rival()
    this.planBot(now)
    return { kind: 'start', by: this.first }
  }
  move(by: Seat, move: Move, now: number): Cue | undefined {
    requireRule(this.match && this.playing, '本局尚未开始或已经结束')
    requireRule(!this.paused || move.type === 'resign', '请等待对方重连')
    const cue = advance(this.match, by, move, this.config)
    this.replyBy = this.match.phase.kind === 'reply' ? now + REPLY_MS : null
    this.bot?.observe(project(this.match, 1), publicCue(cue, 1))
    this.planBot(now)
    if (!this.playing) this.resetReady()
    return cue
  }
}

export class Rooms {
  private readonly byCode = new Map<string, Room>()
  private readonly attached = new Map<Peer, Attachment>()

  constructor(
    private readonly capacity = 300,
    private readonly dealer: typeof deal = deal,
  ) {}
  get size() {
    return this.byCode.size
  }
  has(peer: Peer) {
    return this.attached.has(peer)
  }

  private newCode() {
    let code: string
    do {
      code = Array.from(
        { length: ROOM_LENGTH },
        () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
      ).join('')
    } while (this.byCode.has(code))
    return code
  }

  receive(peer: Peer, m: ClientMessage, now = Date.now()) {
    const reject = (
      code: Extract<ServerMessage, { type: 'error' }>['code'],
      message: string,
      attachment = this.attached.get(peer),
    ) => {
      peer.send({ type: 'error', code, message, room: attachment?.room.view(attachment.seat, now) })
    }
    try {
      const attached = this.attached.get(peer)
      if (m.type === 'command') {
        if (!attached) return reject('gone', '座位已释放，请重新加入')
        const { room, seat } = attached
        this.update(room, now)
        const cmd = m.command
        if (cmd.type === 'leave') {
          this.remove(room, seat, now)
          peer.send({ type: 'left' })
          peer.close()
          return
        }
        const acceptsReady =
          cmd.type === 'ready' && m.revision >= room.readySince[seat] && m.revision <= room.revision
        if (m.revision !== room.revision && !acceptsReady)
          return reject('stale', '牌桌已更新，请重新选择')
        const cue = this.command(room, seat, m, now)
        room.publish(now, cue, { seat, id: m.id })
        return
      }
      if (attached) return reject('denied', '请先离开当前房间')
      let room: Room, seat: Seat
      if (m.type === 'create') {
        if (this.size >= this.capacity) return reject('busy', '牌桌已满，请稍后再试')
        const error = configError(m.config)
        if (error) return reject('invalid', error)
        room = new Room(this.newCode(), m.config)
        seat = 0
        room.players[0] = player(m.name, peer)
        this.byCode.set(room.code, room)
        if (m.practice) {
          room.players[1] = player('灯下客', null)
          room.begin(now, this.dealer)
        }
      } else {
        const found = this.byCode.get(m.code)
        if (found) this.update(found, now)
        if (!found || !this.byCode.has(m.code))
          return reject('gone', '没有找到这张牌桌，房间可能已关闭')
        room = found
        if (m.type === 'join') {
          const open = seats.find((i) => !room.players[i])
          if (open === undefined) return reject('full', '两只猫都已入座')
          seat = open
          room.players[seat] = player(m.name, peer)
          room.match = null
          room.resetReady()
        } else {
          const returning = seats.find(
            (i) => !room.players[i]?.bot && room.players[i]?.token === m.token,
          )
          if (returning === undefined) return reject('gone', '重连时间已过，请重新加入')
          seat = returning
          const member = room.players[seat]!
          const wasAway = member.awayUntil !== null
          if (member.peer) {
            const previous = member.peer
            this.attached.delete(previous)
            previous.send({ type: 'left', replacement: true })
            previous.close()
          }
          member.peer = peer
          member.awayUntil = null
          if (wasAway) room.resume(now)
        }
      }
      this.attached.set(peer, { room, seat })
      room.publish(now, undefined, undefined, seat)
    } catch (error) {
      if (!(error instanceof RuleError)) throw error
      reject('invalid', error.message)
    }
  }

  private command(room: Room, seat: Seat, request: Request, now: number) {
    const cmd = request.command
    if (cmd.type === 'move') return room.move(seat, cmd.move, now)
    requireRule(!room.playing, '开局后设置已锁定')
    if (cmd.type === 'configure') {
      requireRule(room.host === seat, '只有房主可以调整牌组')
      const error = configError(cmd.config)
      if (error) throw new RuleError(error)
      room.config = cmd.config
      room.resetReady()
    }
    if (cmd.type === 'ready') {
      requireRule(room.players[other(seat)] && !room.paused, '请等待对手入座')
      room.players[seat]!.ready = cmd.ready
      room.readySince[seat] = room.revision + 1
      if (room.players.every((p) => p?.ready)) return room.begin(now, this.dealer)
    }
    return undefined
  }

  disconnect(peer: Peer, now = Date.now()) {
    const attached = this.attached.get(peer)
    if (!attached) return
    const { room, seat } = attached
    this.attached.delete(peer)
    const p = room.players[seat]!
    p.peer = null
    p.awayUntil = now + RECONNECT_MS
    if (!room.playing) room.resetReady()
    room.pause(now)
    room.publish(now)
  }

  private remove(room: Room, seat: Seat, now: number) {
    const member = room.players[seat]
    if (!member) return
    if (member.peer) this.attached.delete(member.peer)
    room.players[seat] = null
    const remaining = room.players[other(seat)]
    if (!remaining || remaining.bot) {
      this.byCode.delete(room.code)
      return
    }
    if (room.playing && room.match)
      finish(room.match, other(seat), member.awayUntil ? 'disconnect' : 'resign')
    room.pause(now)
    room.host = other(seat)
    room.resetReady()
    room.publish(now)
  }

  private update(room: Room, now: number) {
    for (const i of seats) {
      const expiry = room.players[i]?.awayUntil
      if (expiry != null && expiry <= now) this.remove(room, i, now)
    }
    const game = room.match
    if (room.paused || !room.playing || !game || !this.byCode.has(room.code)) return
    if (room.replyBy !== null && room.replyBy <= now && game.phase.kind === 'reply') {
      room.publish(now, room.move(game.phase.responder, { type: 'pass' }, now))
    } else if (room.bot && room.botAt !== null && room.botAt <= now) {
      room.publish(now, room.move(1, room.bot.choose(project(game, 1)), now))
    }
  }

  tick(now = Date.now()) {
    for (const room of this.byCode.values()) this.update(room, now)
  }
}
