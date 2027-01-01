import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialConfig, NORMAL, type Config, type InHand } from '../shared/cards'
import {
  RECONNECT_MS,
  REPLY_MS,
  type ClientMessage,
  type Command,
  type Move,
  type RoomView,
  type ServerMessage,
} from '../shared/protocol'
import { parseMessage } from '../server/messages'
import { Rooms, type Peer } from '../server/rooms'

class Player implements Peer {
  token = ''
  room!: RoomView
  messages: ServerMessage[] = []
  closed = false
  send(m: ServerMessage) {
    this.messages.push(m)
    if (m.type === 'welcome') this.token = m.token
    if ('room' in m && m.room) this.room = m.room
  }
  close() {
    this.closed = true
  }
  last() {
    return this.messages.at(-1)
  }
}

function fixed(card: InHand = 'vision', hand = 2) {
  const conf = initialConfig()
  conf.hand = hand
  for (const id of NORMAL) conf.counts[id] = id === card ? 2 * hand : 0
  return conf
}

function setup(config: Config = fixed()) {
  const hub = new Rooms(2),
    a = new Player(),
    b = new Player()
  const t = 10000
  let id = 0
  function send(p: Player, cmd: Command, now = t, revision = p.room.revision) {
    hub.receive(p, { type: 'command', id: ++id, command: cmd, revision }, now)
  }
  hub.receive(a, { type: 'create', name: 'A', practice: false, config }, t)
  const code = a.room.code
  hub.receive(b, { type: 'join', name: 'B', code }, t)
  const start = () => {
    const version = a.room.revision
    send(a, { type: 'ready', ready: true }, t, version)
    send(b, { type: 'ready', ready: true }, t, version)
    const [first, second] = a.room.game!.turn ? [b, a] : [a, b]
    return { first, second }
  }
  const resume = (p: Player, now: number) => {
    const next = new Player()
    hub.receive(next, { type: 'resume', code, token: p.token }, now)
    return next
  }
  return { a, b, hub, send, start, t, code, resume }
}

test('strict message parsing rejects invalid payloads before game code sees them', () => {
  const hello: ClientMessage = {
    type: 'create',
    name: '夜行猫',
    practice: false,
    config: initialConfig(),
  }
  const cmd = (move: unknown) => ({
    type: 'command',
    id: 1,
    revision: 5,
    command: { type: 'move', move },
  })
  const parse = (value: unknown) => parseMessage(JSON.stringify(value))
  assert.deepEqual(parse(hello), hello)
  const moves: Move[] = [
    { type: 'draw' },
    { type: 'pass' },
    { type: 'seen' },
    { type: 'defuse' },
    { type: 'veto' },
    { type: 'resign' },
    { type: 'play', cards: ['candle', 'candle'] },
    { type: 'name', card: 'defuse' },
    { type: 'recover', card: 'attack' },
    { type: 'blind', index: 0 },
    { type: 'place', index: 69 },
  ]
  for (const move of moves) {
    assert.deepEqual(parse(cmd(move)), cmd(move))
    assert.equal(parse(cmd({ ...move, seat: 0 })), null)
  }
  assert.equal(parseMessage('invalid'), null)
  assert.equal(parse({ ...hello, config: { hand: 5, counts: {} } }), null)
  assert.equal(parse({ ...hello, name: '  ' }), null)
  assert.equal(parse({ ...hello, token: 'no' }), null)
  assert.equal(parse(cmd({ type: 'play', cards: ['bomb'] })), null)
  assert.equal(parse(cmd({ type: 'blind', index: -1 })), null)
  assert.equal(parse(cmd({ type: 'place', index: 1.5 })), null)
  assert.equal(parse(cmd({ type: 'draw', card: 'attack' })), null)
  assert.equal(parse(cmd({ type: 'name', card: 'bomb' })), null)
  assert.deepEqual(parse({ type: 'join', code: 'abcdef', name: 'B' }), {
    type: 'join',
    code: 'ABCDEF',
    name: 'B',
  })
})

test('oversized decks are rejected both at creation and when editing a ready table', () => {
  const config = initialConfig()
  for (const id of NORMAL) config.counts[id] = 6
  config.counts.bomb = 3
  const request = { type: 'create', name: 'A', practice: false, config } as const
  assert.deepEqual(parseMessage(JSON.stringify(request)), request)
  const { a, b, hub, send } = setup(config)
  send(b, { type: 'ready', ready: true })
  const before = structuredClone(a.room)
  const oversized = structuredClone(config)
  oversized.counts.bomb++
  const create = { ...request, config: oversized }
  const command = { type: 'configure', config: oversized } as const
  assert.equal(parseMessage(JSON.stringify(create)), null)
  assert.equal(
    parseMessage(JSON.stringify({ type: 'command', revision: a.room.revision, id: 2, command })),
    null,
  )
  const newcomer = new Player()
  hub.receive(newcomer, create)
  assert.equal(newcomer.last()?.type, 'error')
  assert.equal(hub.size, 1)
  send(a, command)
  assert.equal(a.last()?.type, 'error')
  assert.deepEqual(a.room, before)
  assert.equal(b.room.players[1]?.ready, true)
})

test('room capacity, seat secrecy, membership and host-only changes', () => {
  const { a, b, hub, send, t, code } = setup()
  const outsider = new Player()
  hub.receive(outsider, { type: 'join', code, name: 'C' }, t)
  assert.equal(outsider.last()?.type, 'error')
  assert.equal(Boolean(outsider.room), false)
  hub.receive(outsider, { type: 'resume', code, token: 'a'.repeat(43) }, t)
  assert.equal(outsider.last()?.type, 'error')
  assert.equal(JSON.stringify(b.messages).includes(a.token), false)
  const custom = fixed('attack', 5)
  send(b, { type: 'configure', config: custom })
  assert.equal(b.last()?.type, 'error')
  const initial = a.room.revision
  send(b, { type: 'ready', ready: true })
  send(a, { type: 'configure', config: custom })
  assert.deepEqual(a.room.config, custom)
  assert.equal(b.room.players[1]?.ready, false)
  send(b, { type: 'ready', ready: true }, t, initial)
  assert.equal(b.last()?.type, 'error')
  send(a, { type: 'leave' })
  assert.equal(a.closed, true)
  assert.equal(b.room.host, 1)
  hub.receive(outsider, { type: 'join', code, name: 'C' }, t)
  assert.equal(outsider.room.me, 0)
  send(b, { type: 'leave' })
  send(outsider, { type: 'leave' })
  assert.equal(hub.size, 0)
})

test('simultaneous ready is safe, replay after cancellation is ignored, no double play', () => {
  const { a, b, t, start, send } = setup()
  const initial = b.room.revision
  send(a, { type: 'ready', ready: true })
  send(a, { type: 'ready', ready: false })
  send(a, { type: 'ready', ready: true }, t, initial)
  assert.equal(a.last()?.type, 'error')
  assert.equal(b.room.players[0]?.ready, false)
  const { first, second } = start()
  assert.equal(a.room.round, 1)
  send(a, { type: 'configure', config: fixed('skip') })
  assert.equal(a.last()?.type, 'error')
  const rev = first.room.revision
  const play: Command = { type: 'move', move: { type: 'play', cards: ['vision'] } }
  send(first, play)
  send(first, play, t, rev)
  assert.equal(first.last()?.type, 'error')
  assert.deepEqual(second.room.game?.pile, ['vision'])
  assert.equal(first.room.game?.vision?.length, 3)
  assert.equal('vision' in second.room.game!, false)
  send(first, { type: 'move', move: { type: 'seen' } })
  send(first, { type: 'move', move: { type: 'resign' } })
  assert.equal(second.room.game!.phase.kind, 'over')
  const { first: rematch } = start()
  assert.equal(rematch, second)
  assert.equal(first.room.round, 2)
  assert.equal(first.room.game!.pile.length, 0)
})

test('forced passes publish one settled state, no reply timer or extra acknowledgement', () => {
  const { hub, t, start, send } = setup()
  const { first, second } = start()
  const revision = first.room.revision
  send(first, { type: 'move', move: { type: 'play', cards: ['vision'] } })
  for (const player of [first, second]) {
    assert.equal(player.room.revision, revision + 1)
    assert.equal(player.room.replyBy, null)
    assert.equal(player.room.game!.phase.kind, 'vision')
    const m = player.last()
    assert.ok(m?.type === 'state')
    assert.equal(m.cue?.kind, 'effect')
    assert.equal(m.ack !== undefined, player === first)
  }
  assert.equal('vision' in second.room.game!, false)
  hub.tick(t + REPLY_MS + 1)
  assert.equal(second.room.revision, revision + 1)
})

test('each veto and counter gets eight seconds, with automatic pass at the deadline', () => {
  const { hub, t, start, send } = setup(fixed('veto', 5))
  const { first, second } = start()
  send(first, { type: 'move', move: { type: 'play', cards: ['veto', 'veto', 'veto'] } })
  assert.equal(second.room.replyBy, t + 8000)
  hub.tick(t + 5000)
  assert.equal(second.room.game?.phase.kind, 'reply')
  send(second, { type: 'move', move: { type: 'veto' } }, t + 6000)
  assert.equal(first.room.replyBy, t + 14000)
  hub.tick(t + 13999)
  assert.equal(first.room.game?.phase.kind, 'reply')
  hub.tick(t + 14000)
  assert.equal(first.room.game?.phase.kind, 'turn')
  assert.equal(first.room.replyBy, null)
})

test('socket replacement, freeze and resume preserve the original response time', () => {
  const { hub, t, start, send, resume } = setup(fixed('veto', 4))
  const { first, second } = start()
  send(first, { type: 'move', move: { type: 'play', cards: ['veto', 'veto', 'veto'] } })
  const reloaded = resume(second, t + 300)
  assert.equal(second.closed, true)
  assert.equal(reloaded.room.replyBy, t + REPLY_MS)
  hub.disconnect(second, t + 400)
  assert.equal(first.room.reconnectBy, null)
  hub.disconnect(reloaded, t + 1000)
  assert.equal(first.room.replyBy, null)
  assert.equal(first.room.reconnectBy, t + 1000 + RECONNECT_MS)
  send(first, { type: 'move', move: { type: 'draw' } }, t + 2000)
  assert.equal(first.last()?.type, 'error')
  hub.tick(t + 9000)
  assert.equal(first.room.game?.phase.kind, 'reply')
  const back = resume(reloaded, t + 11000)
  assert.equal(back.room.replyBy, t + REPLY_MS + 10000)
  hub.tick(t + REPLY_MS + 9999)
  assert.equal(back.room.game?.phase.kind, 'reply')
  hub.tick(t + REPLY_MS + 10000)
  assert.equal(back.room.game?.phase.kind, 'name')
  assert.equal(back.room.game?.vision, undefined)
})

test('disconnect timeout, expiry, new guest does not inherit private state', () => {
  const { hub, t, start, a, b, code, resume } = setup()
  start()
  hub.disconnect(a, t)
  hub.tick(t + RECONNECT_MS)
  assert.deepEqual(b.room.game?.phase, { kind: 'over', winner: 1, reason: 'disconnect' })
  assert.equal(resume(a, t + RECONNECT_MS).last()?.type, 'error')
  const c = new Player()
  hub.receive(c, { type: 'join', code, name: 'C' }, t + RECONNECT_MS)
  assert.equal(c.room.game, null)
  hub.disconnect(b, t + RECONNECT_MS)
  hub.disconnect(c, t + RECONNECT_MS)
  hub.tick(t + RECONNECT_MS * 2)
  assert.equal(hub.size, 0)
})

test('practice uses a single reserved seat and releases it when the tab expires', () => {
  const a = new Player(),
    hub = new Rooms(1)
  hub.receive(a, { type: 'create', name: 'A', practice: true, config: fixed() }, 1000)
  assert.equal(a.room.players[1]?.bot, true)
  assert.equal(a.room.round, 1)
  hub.disconnect(a, 1200)
  hub.tick(1200 + RECONNECT_MS)
  assert.equal(hub.size, 0)
})
