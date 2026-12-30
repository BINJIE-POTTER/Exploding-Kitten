import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import {
  CARDS,
  CATS,
  NORMAL,
  configError,
  countOf,
  effectOf,
  initialConfig,
  other,
  totalCards,
  type Card,
  type InHand,
  type Seat,
} from '../shared/cards'
import { actor, type Move } from '../shared/protocol'
import { advance, deal, project, publicCue, RuleError, type Match } from '../server/game'
import { Rival } from '../server/bot'
import { closest, openSlots, positionSlots, selectNext } from '../client/game/select'

function seed(value: number) {
  return (limit: number) => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return Math.floor((value / 2 ** 32) * limit)
  }
}
const defaultConfig = initialConfig()
function match(you: InHand[], them: InHand[], stock: Card[] = ['bomb']): Match {
  return { hands: [you, them], pile: [], stock, turn: 0, owed: 0, phase: { kind: 'turn' } }
}
function doMove(g: Match, m: Move, seat: Seat = actor(g)) {
  return advance(g, seat, m, defaultConfig, seed(5))
}
function play(g: Match, ...cards: InHand[]) {
  const cue = doMove(g, { type: 'play', cards })
  return g.phase.kind === 'reply' ? doMove(g, { type: 'pass' }) : cue
}
function reject(g: Match, m: Move, seat?: Seat) {
  const copy = structuredClone(g)
  assert.throws(() => doMove(g, m, seat), RuleError)
  assert.deepEqual(g, copy)
}

test('59 cards, 5 per player, one defuse each, 49 left, no opening bomb', () => {
  assert.equal(totalCards(defaultConfig), 59)
  const rng = seed(512)
  for (let i = 0; i < 500; i++) {
    const game = deal(defaultConfig, (i % 2) as Seat, rng)
    for (const hand of game.hands) {
      assert.equal(hand.length, 5)
      assert.equal(countOf(hand, 'defuse'), 1)
      assert.equal(countOf(hand, 'bomb'), 0)
    }
    assert.equal(game.stock.length, 49)
    assert.equal(game.pile.length, 0)
    assert.equal(countOf(game.stock, 'bomb'), 1)
    assert.equal(countOf(game.stock, 'defuse'), 1)
    for (const card of NORMAL) assert.equal(countOf([...game.stock, ...game.hands.flat()], card), 5)
  }
})

test('custom deck conservation, exact minimum and impossible openings', () => {
  const rng = seed(152)
  for (let i = 0; i < 1200; i++) {
    const config = initialConfig()
    config.hand = 1 + rng(47)
    for (const card of NORMAL) config.counts[card] = rng(13)
    config.counts.bomb = 1 + rng(9)
    config.counts.defuse = 2 + rng(9)
    const short = NORMAL.reduce((sum, c) => sum + config.counts[c], 0) < 2 * (config.hand - 1)
    assert.equal(!!configError(config), short)
    if (short) {
      assert.throws(() => deal(config, 0, rng), RuleError)
      continue
    }
    const g = deal(config, 0, rng)
    for (const card of CARDS)
      assert.equal(countOf([...g.stock, ...g.hands.flat()], card), config.counts[card])
    assert.equal(g.stock.length, totalCards(config) - 2 * config.hand)
  }
  for (const [key, n] of [
    ['bomb', 0],
    ['defuse', 1],
    ['candle', -1],
    ['shuffle', 1.5],
    ['attack', 1000],
  ] as const) {
    const config = initialConfig()
    config.counts[key] = n
    assert.ok(configError(config))
  }
})

test('selection allows prefixes only, supports pair to triple and mixed cats', () => {
  const full: InHand[] = [...CATS, 'candle', 'candle', 'attack', 'attack', 'attack']
  assert.deepEqual(selectNext(full, ['candle'], 'candle', 4), ['candle', 'candle'])
  assert.equal(effectOf(['candle', 'candle'], 4), 'blind')
  assert.equal(effectOf(['candle', 'candle', 'candle'], 4), 'name')
  assert.equal(effectOf(['attack', 'attack'], 4), null)
  assert.deepEqual(selectNext(full, ['attack'], 'attack', 4), ['attack', 'attack'])
  assert.equal(effectOf(['attack', 'attack', 'attack'], 4), 'name')
  assert.equal(effectOf(['attack', 'candle', 'moon', 'bell', 'raven'], 4), null)
  assert.equal(effectOf([...CATS], 0), 'recover')
  assert.equal(openSlots(full, ['candle', 'moon'], 4), 3)
  assert.equal(openSlots(full, ['candle'], 0), 4)
  assert.equal(openSlots(full, ['attack', 'attack'], 4), 1)
  assert.deepEqual(selectNext(full, [...CATS], 'moon', 0), ['candle', 'bell', 'raven', 'mirror'])
  assert.equal(selectNext(['candle'], [], 'candle', 1), null)
  assert.equal(selectNext(full, ['candle', 'candle', 'candle'], 'candle', 1), null)
  assert.equal(effectOf(['candle', 'candle'], 0), null)
  assert.equal(effectOf(['veto', 'veto', 'veto'], 0), null)
  assert.equal(effectOf(['hook'], 0), null)
})

test('hit maps stay readable and centres select precisely on short, portrait and desktop displays', () => {
  for (const [w, h] of [
    [320, 184],
    [390, 303],
    [430, 334],
    [740, 154],
    [1120, 340],
  ]) {
    for (const mode of ['hand', 'blind', 'name', 'recover'] as const) {
      for (let n = 1; n <= (mode === 'blind' ? 18 : 12); n++) {
        const slots = positionSlots(w, h, n, mode)
        assert.equal(closest(slots, -20, -20), -1)
        slots.forEach((s, i) => {
          assert.equal(closest(slots, s.x, s.y), i)
          const angle = (Math.abs(s.angle) * Math.PI) / 180
          const dx = (0.5 * Math.cos(angle) + 0.8 * Math.sin(angle)) * s.width
          const dy = (0.8 * Math.cos(angle) + 0.5 * Math.sin(angle)) * s.width
          assert.ok(s.x - dx >= 0 && s.x + dx <= w)
          assert.ok(s.y - dy >= 0 && s.y + dy <= h)
        })
      }
    }
  }
})

test('illegal moves are atomic, and opponent cannot see private vision or draw contents', () => {
  const g = match(['vision', 'bell', 'hook'], ['veto'], ['defuse', 'bomb', 'moon', 'raven'])
  reject(g, { type: 'play', cards: ['bell'] })
  reject(g, { type: 'play', cards: ['bell', 'bell'] })
  reject(g, { type: 'draw' }, 1)
  doMove(g, { type: 'play', cards: ['vision'] })
  reject(g, { type: 'draw' })
  reject(g, { type: 'pass' }, 0)
  doMove(g, { type: 'pass' })
  assert.deepEqual(project(g, 0).vision, ['defuse', 'bomb', 'moon'])
  assert.equal('vision' in project(g, 1), false)
  assert.equal('stock' in project(g, 1), false)
  reject(g, { type: 'veto' }, 1)
  doMove(g, { type: 'seen' })
  const cue = doMove(g, { type: 'draw' })
  assert.deepEqual(publicCue(cue, 1), { kind: 'draw', by: 0 })
  assert.deepEqual(publicCue(cue, 0), { kind: 'draw', by: 0, card: 'defuse' })
  assert.equal(g.turn, 1)
  play(match(['shuffle'], []), 'shuffle')
})

test('only real veto choices open a reply window, including when countering', () => {
  const g = match(['attack'], ['skip'])
  assert.deepEqual(doMove(g, { type: 'play', cards: ['attack'] }), {
    kind: 'effect',
    by: 0,
    action: 'attack',
    played: ['attack'],
  })
  assert.deepEqual(g.phase, { kind: 'turn' })
  assert.equal(g.turn, 1)
  assert.equal(g.owed, 2)
  reject(g, { type: 'pass' })
  assert.equal(doMove(g, { type: 'play', cards: ['skip'] })?.kind, 'effect')
  assert.equal(g.owed, 1)
  assert.equal(g.turn, 1)

  const h = match(['attack', 'veto'], ['veto'])
  assert.equal(doMove(h, { type: 'play', cards: ['attack'] })?.kind, 'play')
  assert.equal(doMove(h, { type: 'veto' })?.kind, 'veto')
  assert.equal(actor(h), 0)
  assert.deepEqual(doMove(h, { type: 'veto' }), {
    kind: 'effect',
    by: 0,
    action: 'attack',
    played: ['veto'],
  })
  assert.deepEqual(h.phase, { kind: 'turn' })
  assert.equal(h.owed, 2)
  assert.deepEqual(h.pile, ['attack', 'veto', 'veto'])
})

test('all legal attack debt transitions and cancellation preserve remaining turns', () => {
  const g = match(['attack', 'skip', 'skip', 'skip'], ['attack', 'skip', 'veto'])
  play(g, 'attack')
  assert.deepEqual([g.turn, g.owed], [1, 2])
  play(g, 'skip')
  assert.deepEqual([g.turn, g.owed], [1, 1])
  play(g, 'attack')
  assert.deepEqual([g.turn, g.owed], [0, 3])
  doMove(g, { type: 'play', cards: ['skip'] })
  assert.equal(doMove(g, { type: 'veto' })?.kind, 'cancel')
  assert.deepEqual([g.turn, g.owed], [0, 3])
  assert.deepEqual(g.pile, ['attack', 'skip', 'attack', 'skip', 'veto'])
  play(g, 'skip')
  play(g, 'skip')
  assert.deepEqual([g.turn, g.owed], [0, 1])
  const h = match(['attack', 'defuse'], ['attack'])
  play(h, 'attack')
  play(h, 'attack')
  assert.deepEqual([h.turn, h.owed], [0, 4])
  doMove(h, { type: 'draw' })
  doMove(h, { type: 'defuse' })
  doMove(h, { type: 'place', index: 0 })
  assert.deepEqual([h.turn, h.owed], [0, 3])
  doMove(h, { type: 'draw' })
  assert.deepEqual(h.phase, { kind: 'over', winner: 1, reason: 'explosion' })
})

test('spending the last target card on a veto never strands blind choice', () => {
  const g = match(['hook', 'veto'], ['veto'])
  doMove(g, { type: 'play', cards: ['hook'] })
  doMove(g, { type: 'veto' })
  assert.equal(doMove(g, { type: 'veto' })?.kind, 'cancel')
  assert.equal(g.phase.kind, 'turn')
  assert.equal(g.turn, 0)
  assert.deepEqual(g.pile, ['hook', 'veto', 'veto'])
})

test('negation parity works for combinations, including a named-card miss', () => {
  const g = match(['shuffle', 'shuffle', 'shuffle', 'veto'], ['defuse', 'veto'])
  doMove(g, { type: 'play', cards: ['shuffle', 'shuffle', 'shuffle'] })
  doMove(g, { type: 'veto' })
  doMove(g, { type: 'veto' })
  assert.equal(g.phase.kind, 'name')
  reject(g, { type: 'recover', card: 'veto' })
  assert.deepEqual(doMove(g, { type: 'name', card: 'attack' }), {
    kind: 'taken',
    how: 'name',
    by: 0,
    card: 'attack',
    miss: true,
  })
  assert.equal(g.pile.length, 5)
  assert.deepEqual(g.hands, [[], ['defuse']])
  const h = match(['veto', 'veto', 'veto'], ['defuse', 'defuse'])
  play(h, 'veto', 'veto', 'veto')
  doMove(h, { type: 'name', card: 'defuse' })
  assert.deepEqual(h.hands, [['defuse'], ['defuse']])
})

test('pair, hook and five cats recover a single card from the proper source', () => {
  for (const group of [['moon', 'moon'], ['hook']] as InHand[][]) {
    const g = match([...group], ['bell', 'defuse'])
    play(g, ...group)
    assert.equal(g.phase.kind, 'blind')
    reject(g, { type: 'blind', index: 2 })
    const c = g.hands[1][1]
    doMove(g, { type: 'blind', index: 1 })
    assert.deepEqual(g.hands[0], [c])
    assert.equal(g.hands[1].length, 1)
  }
  const g = match(['defuse'], [...CATS])
  doMove(g, { type: 'draw' })
  doMove(g, { type: 'defuse' })
  doMove(g, { type: 'place', index: 0 })
  play(g, ...CATS)
  reject(g, { type: 'recover', card: 'hook' })
  doMove(g, { type: 'recover', card: 'defuse' })
  assert.deepEqual(g.hands[1], ['defuse'])
  assert.deepEqual(g.pile, [...CATS])
  const h = match([...CATS], [])
  play(h, ...CATS)
  doMove(h, { type: 'recover', card: 'bell' })
  assert.equal(h.pile.length, 4)
})

test('defusing is mandatory, one secret insertion and no replacement draw', () => {
  for (const index of [0, 1, 2, 3]) {
    const g = match(['defuse', 'skip', 'veto'], [], ['bomb', 'skip', 'bomb', 'attack'])
    doMove(g, { type: 'draw' })
    reject(g, { type: 'veto' })
    reject(g, { type: 'play', cards: ['skip'] })
    doMove(g, { type: 'defuse' })
    reject(g, { type: 'place', index: 4 })
    const cue = doMove(g, { type: 'place', index })
    assert.equal(g.stock[index], 'bomb')
    assert.equal(g.turn, 1)
    assert.deepEqual(g.hands[0], ['skip', 'veto'])
    assert.deepEqual(publicCue(cue, 1), { kind: 'placed', by: 0 })
  }
})

test('120 automated duels terminate with no duplicated or lost card', () => {
  const rng = seed(5592)
  for (let n = 0; n < 120; n++) {
    const g = deal(defaultConfig, 0, rng)
    const bots = [new Rival(rng), new Rival(rng)]
    let steps = 0
    while (g.phase.kind !== 'over') {
      const who = actor(g)
      if (g.phase.kind === 'reply') assert.ok(g.hands[who].includes('veto'))
      const move = bots[who].choose(project(g, who))
      const cue = advance(g, who, move, defaultConfig, rng)
      for (const seat of [who, other(who)]) bots[seat].observe(project(g, seat), publicCue(cue, seat))
      const all: Card[] = [...g.hands.flat(), ...g.stock, ...g.pile]
      if (['danger', 'place', 'over'].includes(g.phase.kind)) all.push('bomb')
      for (const card of CARDS) assert.equal(countOf(all, card), defaultConfig.counts[card])
      assert.ok(++steps < 500)
    }
    assert.equal(g.phase.reason, 'explosion')
  }
})
