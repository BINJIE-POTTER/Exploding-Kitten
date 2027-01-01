import { randomInt } from 'node:crypto'
import {
  NORMAL,
  PLAYER_COUNT,
  configError,
  contains,
  effectOf,
  other,
  type Card,
  type Config,
  type InHand,
  type Pair,
  type PlayerCount,
  type Seat,
} from '../shared/cards'
import {
  actor,
  type Cue,
  type EndReason,
  type GameView,
  type Move,
  type Phase,
  type Reply,
} from '../shared/protocol'

export type Random = (limit: number) => number
export class RuleError extends Error {}
export function requireRule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message)
}

// The server owns both hands and the ordered stock. Index zero is always the top.
export interface Match {
  hands: Pair<InHand[]>
  stock: Card[]
  pile: InHand[]
  turn: Seat
  owed: number
  phase: Phase
}

function shuffle<T>(a: T[], random: Random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = random(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
}

export function dealCards(config: Config, players: PlayerCount, random: Random = randomInt) {
  const error = configError(config, players)
  if (error) throw new RuleError(error)
  const { counts, hand } = config
  const ordinary: InHand[] = NORMAL.flatMap((c) => Array<InHand>(counts[c]).fill(c))
  shuffle(ordinary, random)
  const hands = Array.from({ length: players }, (): InHand[] => ['defuse'])
  for (let i = 1; i < hand; i++) {
    for (const cards of hands) cards.push(ordinary.pop()!)
  }
  const stock: Card[] = [
    ...ordinary,
    ...Array<Card>(counts.bomb).fill('bomb'),
    ...Array<Card>(counts.defuse - players).fill('defuse'),
  ]
  shuffle(stock, random)
  return { hands, stock }
}

export function deal(config: Config, first: Seat, random: Random = randomInt): Match {
  const {
    hands: [a, b],
    stock,
  } = dealCards(config, PLAYER_COUNT, random)
  return { hands: [a, b], stock, pile: [], turn: first, owed: 0, phase: { kind: 'turn' } }
}

export function project(game: Match, me: Seat): GameView {
  const { hands, stock, pile, turn, owed, phase } = game
  return {
    turn,
    owed,
    hand: [...hands[me]],
    rivalSize: hands[other(me)].length,
    stockSize: stock.length,
    pile: [...pile],
    phase,
    ...(phase.kind === 'vision' && turn === me ? { vision: stock.slice(0, 3) } : {}),
  }
}

export function publicCue(cue: Cue | undefined, me: Seat): Cue | undefined {
  if (cue?.kind === 'draw' && cue.by !== me) return { kind: 'draw', by: cue.by }
  return cue
}

export function finish(game: Match, winner: Seat, reason: EndReason) {
  game.phase = { kind: 'over', winner, reason }
}

function endTurn(g: Match) {
  g.owed = Math.max(0, g.owed - 1)
  if (!g.owed) g.turn = other(g.turn)
  g.phase = { kind: 'turn' }
}

// A response window only exists if the next player has a choice. Resolve
// forced passes in this same move, including the end of a counter-veto chain.
function offerReply(g: Match, reply: Reply, random: Random): Cue {
  const by = other(reply.responder)
  if (g.hands[reply.responder].includes('veto')) {
    g.phase = reply
    return reply.vetoes
      ? { kind: 'veto', by }
      : { kind: 'play', by, cards: reply.cards, action: reply.action }
  }
  const cue = resolve(g, reply, random)
  if (cue.kind === 'effect') cue.played = reply.vetoes ? ['veto'] : reply.cards
  return cue
}

function resolve(g: Match, reply: Reply, random: Random): Cue {
  const by = g.turn
  const action = reply.action
  const rival = g.hands[other(by)]
  g.phase = { kind: 'turn' }
  if (reply.vetoes % 2 === 1) return { kind: 'cancel', by }
  switch (action) {
    case 'attack':
      // A regular attack costs the other player two turns. A counter passes
      // every still-owed turn, including this one, plus two more.
      g.owed += 2
      g.turn = other(by)
      break
    case 'skip':
      endTurn(g)
      break
    case 'shuffle':
      shuffle(g.stock, random)
      break
    case 'vision':
    case 'recover':
      g.phase = { kind: action }
      break
    case 'hook':
    case 'blind':
    case 'name':
      // The final opposing card may have been spent on a veto.
      if (!rival.length) return { kind: 'cancel', by }
      if (action === 'name') g.phase = { kind: 'name' }
      else {
        shuffle(rival, random)
        g.phase = { kind: 'blind' }
      }
  }
  return { kind: 'effect', action, by }
}

// Each transition validates all user input before it changes any collection.
export function advance(
  g: Match,
  by: Seat,
  m: Move,
  config: Config,
  random: Random = randomInt,
): Cue | undefined {
  const phase = g.phase
  requireRule(phase.kind !== 'over', '本局已经结束')
  if (m.type === 'resign') {
    finish(g, other(by), 'resign')
    return
  }
  requireRule(actor(g) === by, '还没轮到你')
  const hand = g.hands[by],
    rival = g.hands[other(by)]
  switch (phase.kind) {
    case 'turn': {
      if (m.type === 'draw') {
        const card = g.stock.shift()!
        if (card === 'bomb') {
          if (!hand.includes('defuse')) {
            finish(g, other(by), 'explosion')
            return { kind: 'explosion', by }
          }
          g.phase = { kind: 'danger' }
          return { kind: 'danger', by }
        }
        hand.push(card)
        endTurn(g)
        return { kind: 'draw', card, by }
      }
      requireRule(m.type === 'play', '请出牌或摸牌')
      const effect = effectOf(m.cards, rival.length)
      requireRule(effect && contains(hand, m.cards), '牌型、数量或目标不符合规则')
      for (const card of m.cards) hand.splice(hand.indexOf(card), 1)
      g.pile.push(...m.cards)
      return offerReply(
        g,
        { kind: 'reply', action: effect, cards: m.cards, responder: other(by), vetoes: 0 },
        random,
      )
    }
    case 'reply': {
      if (m.type === 'pass') return resolve(g, phase, random)
      requireRule(m.type === 'veto' && hand.includes('veto'), '请选择「否决」或「继续」')
      hand.splice(hand.indexOf('veto'), 1)
      g.pile.push('veto')
      return offerReply(g, { ...phase, responder: other(by), vetoes: phase.vetoes + 1 }, random)
    }
    case 'vision':
      requireRule(m.type === 'seen', '请先收好预知的牌')
      g.phase = { kind: 'turn' }
      return { kind: 'seen', by }
    case 'danger':
      requireRule(m.type === 'defuse' && hand.includes('defuse'), '只能使用拆解')
      hand.splice(hand.indexOf('defuse'), 1)
      g.pile.push('defuse')
      g.phase = { kind: 'place' }
      return { kind: 'defuse', by }
    case 'place':
      requireRule(
        m.type === 'place' && Number.isInteger(m.index) && m.index >= 0 && m.index <= g.stock.length,
        '请指定有效的放回位置',
      )
      g.stock.splice(m.index, 0, 'bomb')
      endTurn(g)
      return { kind: 'placed', by }
    case 'blind': {
      requireRule(
        m.type === 'blind' && Number.isInteger(m.index) && m.index >= 0 && m.index < rival.length,
        '请选一张牌背',
      )
      const [card] = rival.splice(m.index, 1)
      hand.push(card)
      g.phase = { kind: 'turn' }
      return { kind: 'taken', by, card, how: 'blind', miss: false }
    }
    case 'recover':
    case 'name': {
      requireRule(m.type === phase.kind && config.counts[m.card] > 0, '请选择本局可用的牌')
      const source = m.type === 'recover' ? g.pile : rival
      const i = source.lastIndexOf(m.card)
      requireRule(i !== -1 || m.type === 'name', '这张牌不在共享弃牌堆')
      if (i !== -1) hand.push(source.splice(i, 1)[0])
      g.phase = { kind: 'turn' }
      return { kind: 'taken', by, card: m.card, how: m.type, miss: i === -1 }
    }
  }
}
