import {
  CATS,
  HAND_CARDS,
  TITLES,
  contains,
  countOf,
  effectOf,
  isCat,
  same,
  type Config,
  type InHand,
  type Face,
} from '../../shared/cards'
import type { GameView } from '../../shared/protocol'

export const PAGE_SIZE = 18
export type RackKind = 'hand' | 'blind' | 'name' | 'recover'
export type Stack = { face: Exclude<Face, 'bomb'>; copies: number; index: number }
export function stacks(g: GameView, mode: RackKind, config: Config, page: number): Stack[] {
  if (mode === 'blind') {
    const start = PAGE_SIZE * page
    return Array.from({ length: Math.min(PAGE_SIZE, g.rivalSize - start) }, (_, i) => ({
      face: 'back',
      copies: 1,
      index: start + i,
    }))
  }
  const pool = mode === 'recover' ? g.pile : g.hand
  return HAND_CARDS.map((face, index) => ({
    face,
    index,
    copies: mode === 'name' ? Number(config.counts[face] > 0) : countOf(pool, face),
  })).filter((s) => s.copies > 0)
}

function reachable(hand: InHand[], picked: InHand[], target: number) {
  if (!contains(hand, picked)) return false
  if (effectOf(picked, target)) return true
  // Two identical action cards can be an intermediate selection on the way
  // to a triple. A lone cat can also be the start of a pair or a set.
  if (target && same(picked) && picked.length <= 2) {
    const have = countOf(hand, picked[0])
    if (have >= 3 || (isCat(picked[0]) && have >= 2)) return true
  }
  return (
    picked.length < 5 &&
    picked.every(isCat) &&
    new Set(picked).size === picked.length &&
    CATS.every((id) => hand.includes(id))
  )
}

export function selectNext(
  hand: InHand[],
  picked: InHand[],
  id: InHand,
  target: number,
): InHand[] | null {
  if (picked.length > 1 && !same(picked) && picked.includes(id)) return picked.filter((c) => c !== id)
  const next = [...picked, id]
  if (reachable(hand, next, target)) return next
  if (picked.length === 1) {
    // A second tap adds a copy when it can make a combo. Otherwise the
    // raised card itself is the undo target, including a lone cat.
    if (picked[0] === id) return []
    if (reachable(hand, [id], target)) return [id]
  }
  return null
}

export function invalidReason(hand: InHand[], selected: InHand[], id: InHand, rivalSize: number) {
  if (selected.length) return '先点桌上的牌收回来，再选别的'
  if (!rivalSize && (id === 'hook' || isCat(id))) return '对方手里没牌了'
  if (id === 'veto') return '对方出牌时可以否决'
  if (id === 'defuse') return '摸到炸弹时使用'
  if (isCat(id) && countOf(hand, id) < 2) return '还差一张相同的猫牌，或凑齐五种猫'
  return '这张牌现在不能出'
}

export function openSlots(hand: InHand[], picked: InHand[], rivalSize: number) {
  if (!picked.length || effectOf(picked, rivalSize)) return 0
  if (!same(picked)) return 5 - picked.length
  if (isCat(picked[0])) {
    if (rivalSize && countOf(hand, picked[0]) >= 2) return 2 - picked.length
    return 5 - picked.length
  }
  return 3 - picked.length
}

export function combinationHint(hand: InHand[], picked: InHand[], rivalSize: number, missing: number) {
  if (missing && picked.length + missing === CATS.length) return `再选 ${missing} 种猫可取回弃牌`
  const first = picked[0]
  if (!first || picked.length >= 3 || !selectNext(hand, picked, first, rivalSize)?.length) return ''
  if (isCat(first) && picked.length === 1) return `再点一张${TITLES[first]}就能抽取`
  return `再选 ${3 - picked.length} 张${TITLES[first]}可点名`
}

export type Slot = {
  x: number
  y: number
  width: number
  angle: number
  row: number
  halfX: number
  halfY: number
}
export function positionSlots(width: number, height: number, n: number, mode: RackKind): Slot[] {
  if (!n || width < 1 || height < 1) return []
  const blind = mode === 'blind'
  // Short landscape phones have horizontal space for the entire catalogue.
  // Give a single row priority when a second would make the titles too small.
  const landscape = width >= 500 && width / height > 2.75
  const columns = blind
    ? width >= 740 || landscape
      ? 9
      : 6
    : width >= 870 || landscape
      ? 12
      : width >= 610
        ? 8
        : 6
  const rows = Math.ceil(n / columns)
  const perRow = Math.ceil(n / rows)
  const single = rows === 1
  const wMargin = Math.min(width * 0.105, 68)
  const maxCard = blind ? 86 : single ? 142 : 104
  const cell = height / rows
  const spacing = blind ? 1.09 : single ? 0.714 : 0.85
  const size = Math.min(
    maxCard,
    cell * (blind ? 0.525 : single ? 0.417 : 0.466),
    (width - wMargin) / (1 + (Math.max(2, perRow) - 1) * spacing),
  )
  const stride = Math.min(
    size * (blind ? 1.138 : 1.032),
    (width - size - wMargin) / Math.max(1, perRow - 1),
  )
  const rise = blind ? 0.09 : single ? 0.302 : 0.182
  const step = Math.min(size * (blind ? 1.86 : 2.078), cell)
  return Array.from({ length: n }, (_, idx) => {
    const row = Math.floor(idx / perRow)
    const length = Math.min(perRow, n - row * perRow)
    const along = idx - row * perRow - (length - 1) * 0.5
    const bend = along / Math.max(1, (length - 1) * 0.5)
    return {
      x: width * 0.5 + along * stride,
      y:
        height * (blind ? 0.5 : single ? 0.51 : 0.518) +
        (row - (rows - 1) * 0.5) * step +
        (length > 1 ? bend * bend - 0.36 : 0) * rise * size,
      width: size,
      angle: bend * (blind ? 3.8 : single ? 11.8 : 6.2),
      row,
      halfX: Math.max(size * 0.58, stride * 0.51),
      halfY: Math.max(0.96 * size, Math.min(cell * 0.5, 1.04 * size)),
    }
  })
}

export function closest(slots: Slot[], x: number, y: number, previous = -1) {
  let best = -1,
    distance = Infinity
  for (const [i, slot] of slots.entries()) {
    const dx = Math.abs(x - slot.x),
      dy = Math.abs(y - slot.y)
    if (dx > slot.halfX || dy > slot.halfY) continue
    // In the overlap, keep the current card until the finger is clearly
    // closer to its neighbour. Never extend the hit area outside the rack.
    const d = Math.sqrt(dx * dx + dy * dy * 0.525) - (i === previous ? 6 : 0)
    if (d < distance) {
      distance = d
      best = i
    }
  }
  return best
}
