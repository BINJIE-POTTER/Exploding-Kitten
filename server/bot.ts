import { CATS, HAND_CARDS, countOf, type InHand } from '../shared/cards'
import type { Cue, GameView, Move } from '../shared/protocol'
import { randomInt } from 'node:crypto'
import type { Random } from './game'

// Practice seats receive the same redacted view as a remote player. The bot
// remembers what it saw until someone changes the deck.
export class Rival {
  private next?: 'danger' | 'safe'
  private plays = 0
  constructor(private readonly random: Random = randomInt) {}

  observe(g: GameView, cue?: Cue) {
    if (g.vision) this.next = g.vision[0] === 'bomb' ? 'danger' : 'safe'
    if (
      cue?.kind === 'placed' ||
      cue?.kind === 'draw' ||
      (cue?.kind === 'effect' && cue.action === 'shuffle')
    )
      this.next = undefined
    if (g.turn === 0 || cue?.kind === 'draw') this.plays = 0
  }

  choose(g: GameView): Move {
    const { phase, hand, rivalSize, stockSize, owed } = g
    const has = (id: InHand) => hand.includes(id)
    const play = (...cards: InHand[]): Move => ({ type: 'play', cards })
    switch (phase.kind) {
      case 'reply': {
        const valuable = phase.vetoes > 0 || !['vision', 'shuffle'].includes(phase.action)
        return { type: has('veto') && valuable && this.random(5) !== 0 ? 'veto' : 'pass' }
      }
      case 'vision':
        return { type: 'seen' }
      case 'danger':
        return { type: 'defuse' }
      case 'place':
        return { type: 'place', index: Math.min(stockSize, Math.max(0, owed - 1)) }
      case 'blind':
        return { type: 'blind', index: this.random(rivalSize) }
      case 'name':
        return { type: 'name', card: 'defuse' }
      case 'recover': {
        const priority: InHand[] = ['defuse', 'attack', 'skip', 'hook', 'veto']
        return { type: 'recover', card: priority.find((c) => g.pile.includes(c)) ?? g.pile[0] }
      }
      case 'turn': {
        if (this.plays++ >= 4) return { type: 'draw' }
        const avoid = this.next === 'danger' || stockSize <= 2 || owed > 0
        if (avoid && has('attack')) return play('attack')
        if (avoid && has('skip')) return play('skip')
        if (this.next === 'danger' && has('shuffle') && stockSize > 1) return play('shuffle')
        if (this.next === 'safe') return { type: 'draw' }
        if (CATS.every(has) && g.pile.includes('defuse')) return play(...CATS)
        if (rivalSize) {
          const triple = HAND_CARDS.find((c) => c !== 'defuse' && c !== 'veto' && countOf(hand, c) >= 3)
          if (triple) return play(triple, triple, triple)
          const pair = CATS.find((c) => countOf(hand, c) >= 2)
          if (pair) return play(pair, pair)
          if (has('hook')) return play('hook')
        }
        if (!this.next && has('vision') && stockSize > 1) return play('vision')
        if (has('attack') && (!has('defuse') || this.random(3) === 0)) return play('attack')
        return { type: 'draw' }
      }
      case 'over':
        throw new Error('The practice game is over')
    }
  }
}
