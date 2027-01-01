import { NORMAL, type Card, type InHand, type Pair } from '../shared/cards'

export type Position = { hands: Pair<InHand[]>; stock: Card[] }

export function openingBomb(remaining: number): Position {
  return {
    hands: [['defuse'], ['defuse']],
    stock: ['bomb', ...Array.from({ length: remaining }, (_, i) => NORMAL[i % NORMAL.length])],
  }
}

export function sameHands(cards: readonly InHand[], stock: Card[] = ['bomb']): Position {
  return {
    hands: [
      ['defuse', ...cards],
      ['defuse', ...cards],
    ],
    stock,
  }
}

export function fullTable(): Position {
  return sameHands([...NORMAL, ...NORMAL, 'veto', 'veto', 'attack'], [...NORMAL, 'bomb'])
}
