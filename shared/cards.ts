export const ACTIONS = ['vision', 'shuffle', 'skip', 'attack', 'hook', 'veto'] as const
export const CATS = ['candle', 'moon', 'bell', 'raven', 'mirror'] as const
export const NORMAL = [...ACTIONS, ...CATS] as const
export const HAND_CARDS = ['defuse', ...NORMAL] as const
export const CARDS = ['bomb', ...HAND_CARDS] as const

export type Card = (typeof CARDS)[number]
export type InHand = (typeof HAND_CARDS)[number]
type Active = Exclude<(typeof ACTIONS)[number], 'veto'>
export type Effect = Active | 'blind' | 'name' | 'recover'
export type Face = Card | 'back'
export type Seat = 0 | 1
export type Pair<T> = [T, T]
export const other = (p: Seat): Seat => (p === 0 ? 1 : 0)

export const TITLES: Record<Face, string> = {
  bomb: '炸弹',
  defuse: '拆解',
  vision: '预知',
  shuffle: '洗牌',
  skip: '跳过',
  attack: '攻击',
  hook: '抽取',
  veto: '否决',
  candle: '烛猫',
  moon: '月猫',
  bell: '铃猫',
  raven: '鸦猫',
  mirror: '镜猫',
  back: '牌背',
}
export const EFFECT_NAMES: Record<Effect, string> = {
  vision: TITLES.vision,
  shuffle: TITLES.shuffle,
  skip: TITLES.skip,
  attack: TITLES.attack,
  hook: TITLES.hook,
  blind: TITLES.hook,
  name: '点名',
  recover: '取回',
}

export type Config = { hand: number; counts: Record<Card, number> }
// Deck budgets use the intended table size, never the number currently
// connected. The live match and its two private views still use Pair.
export type PlayerCount = 2 | 3 | 4
export const PLAYER_COUNT: PlayerCount = 2
export const MAX_COPIES = 12
export const MAX_HAND = 10
export const deckCapacity = (players: PlayerCount = PLAYER_COUNT) => 48 + 12 * players
export function initialConfig(players: PlayerCount = PLAYER_COUNT): Config {
  return {
    hand: 5,
    counts: {
      bomb: players - 1,
      defuse: players + 1,
      vision: 5,
      shuffle: 5,
      skip: 5,
      attack: 5,
      hook: 5,
      veto: 5,
      candle: 5,
      moon: 5,
      bell: 5,
      raven: 5,
      mirror: 5,
    },
  }
}
export function minimum(key: Card | 'hand', players: PlayerCount = PLAYER_COUNT) {
  if (key === 'hand') return 1
  if (key === 'bomb') return players - 1
  if (key === 'defuse') return players
  return 0
}
export function maximum(key: Card | 'hand', players: PlayerCount = PLAYER_COUNT) {
  if (key === 'hand') return MAX_HAND
  if (key === 'bomb') return players * 2
  if (key === 'defuse') return players * 3
  return MAX_COPIES
}
export const totalCards = ({ counts }: Config) => CARDS.reduce((n, id) => n + counts[id], 0)
export const startingStock = (config: Config, players: PlayerCount = PLAYER_COUNT) =>
  totalCards(config) - players * config.hand

export function configError(config: Config, players: PlayerCount = PLAYER_COUNT): string | null {
  const { hand, counts } = config
  for (const key of [...CARDS, 'hand'] as const) {
    const v = key === 'hand' ? hand : counts[key]
    const min = minimum(key, players),
      max = maximum(key, players)
    if (!Number.isInteger(v) || v < min || v > max)
      return `${key === 'hand' ? '每人起手' : TITLES[key]}可设为 ${min} 至 ${max} 张`
  }
  const limit = deckCapacity(players)
  const excess = totalCards(config) - limit
  if (excess > 0) return `${players} 人局最多 ${limit} 张牌，请减少 ${excess} 张`
  const missing = players * (hand - 1) - NORMAL.reduce((n, id) => n + counts[id], 0)
  return missing > 0 ? '还差 ' + missing + ' 张功能牌或猫牌，请补牌或减少起手数' : null
}

export const isCat = (c: Card): c is (typeof CATS)[number] => CATS.some((id) => id === c)
const isActive = (c: Card): c is Active => ACTIONS.some((id) => id === c && id !== 'veto')
export const countOf = (cards: readonly Card[], id: Card) =>
  cards.reduce((n, c) => n + Number(c === id), 0)
export const same = (cards: readonly Card[]) => cards.length > 0 && cards.every((c) => c === cards[0])

// Both the selection preview and the authority use the same combination grammar.
export function effectOf(cards: readonly InHand[], targetSize: number): Effect | null {
  const first = cards[0]
  if (cards.length === 1 && isActive(first)) return first === 'hook' && !targetSize ? null : first
  if (cards.length === 2 && same(cards) && isCat(first) && targetSize) return 'blind'
  if (cards.length === 3 && same(cards) && targetSize) return 'name'
  if (cards.length === 5 && CATS.every((id) => cards.includes(id))) return 'recover'
  return null
}
export function contains(hand: readonly InHand[], cards: readonly InHand[]) {
  return [...new Set(cards)].every((c) => countOf(hand, c) >= countOf(cards, c))
}
