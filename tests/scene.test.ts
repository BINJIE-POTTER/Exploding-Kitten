import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SHUFFLE_MS } from '../client/game/timing'
import { InkLight } from '../client/scene/CardInk'
import { Pulse } from '../client/scene/motion'

test('deck glow rises smoothly and reaches the same brightness at 20–120 Hz', () => {
  const samples: number[] = []
  for (const hz of [20, 30, 60, 90, 120]) {
    const light = new InkLight()
    for (let frame = 1; frame <= hz; frame++) {
      const before = light.level
      light.update(1, 1 / hz, false)
      assert.ok(light.level >= before && light.level <= 1)
      if (frame === 1) assert.ok(light.level > 0 && light.level < (hz >= 60 ? 0.06 : 0.3))
      if (frame % (hz / 10) === 0) {
        const tick = frame / (hz / 10)
        samples[tick] ??= light.level
        assert.ok(Math.abs(light.level - samples[tick]) < 1e-6)
      }
    }
    assert.equal(light.level, 1)
  }
  assert.ok(samples[3] > 0.95)
})

test('rapid hover reversals preserve momentum and settle back to the ready light', () => {
  const light = new InkLight()
  light.update(1, 0.05, false)
  const before = light.level
  light.update(0, 1 / 120, false)
  assert.ok(light.level > before && light.level - before < 0.07)
  for (let i = 0; i < 60; i++) {
    light.update([1, 0, 0.235][i % 3], 1 / 60, false)
    assert.ok(light.level >= 0 && light.level <= 1)
  }
  for (let i = 0; i < 60; i++) light.update(0.235, 1 / 60, false)
  assert.equal(light.level, 0.235)
})

test('reduced motion and long frame gaps discard stale glow and velocity', () => {
  for (const still of [true, false]) {
    const light = new InkLight()
    light.update(1, 0.05, false)
    light.update(0, still ? 1 / 60 : 2, still)
    assert.equal(light.level, 0)
    light.update(0, 1 / 60, false)
    assert.equal(light.level, 0)
  }
})

test('quick follow-up moves preserve the shuffle, danger, return and impact clocks', () => {
  const pulse = new Pulse(1)
  pulse.setCue({ kind: 'effect', action: 'shuffle', by: 0 }, 1, false)
  pulse.setCue({ kind: 'play', action: 'skip', cards: ['skip'], by: 0 }, 1.2, false)
  const end = 1 + SHUFFLE_MS / 1000
  assert.equal(pulse.shuffle, 1)
  assert.ok(pulse.moving(end - 0.01))
  assert.ok(!pulse.moving(end + 0.01))

  pulse.setCue({ kind: 'danger', by: 1 }, 3, false)
  pulse.setCue({ kind: 'defuse', by: 1 }, 3.5, false)
  assert.equal(pulse.danger, 3)
  pulse.setCue({ kind: 'placed', by: 1 }, 4, false)
  pulse.setCue({ kind: 'effect', action: 'attack', by: 0 }, 4.1, false)
  assert.equal(pulse.placed, 4)
  const impact = pulse.impact(4.4)
  pulse.setCue({ kind: 'draw', by: 1 }, 4.3, false)
  assert.ok(impact > 0)
  assert.equal(pulse.impact(4.4), impact)
  assert.ok(pulse.placed < 0)
})

test('only the recipient recoils when an attack lands or is passed back', () => {
  const players = [new Pulse(0), new Pulse(1)] as const
  for (const [i, by] of ([0, 1, 0] as const).entries()) {
    const t = 10 + i * 0.25
    const target = players[1 - by]
    const sender = players[by]
    for (const p of players) p.setCue({ kind: 'effect', action: 'attack', by }, t, false)
    assert.equal(sender.impact(t + 0.14), 0)
    assert.equal(sender.recoil(t + 0.14, 82), 0)
    assert.ok(target.recoil(t + 0.14, 82) > 0.3)
  }
})

test('pending and vetoed attacks never shake either seat', () => {
  for (const me of [0, 1] as const) {
    const pulse = new Pulse(me)
    pulse.setCue({ kind: 'play', action: 'attack', cards: ['attack'], by: 0 }, 1, false)
    assert.equal(pulse.impact(1.14), 0)
    pulse.setCue({ kind: 'veto', by: 1 }, 2, false)
    pulse.setCue({ kind: 'cancel', by: 0 }, 3, false)
    assert.equal(pulse.impact(3.14), 0)
    pulse.setCue({ kind: 'explosion', by: 0 }, 4, false)
    assert.ok(pulse.impact(4.7) > 0)
  }
})

test('an attack pushes once and returns to rest without a second camera or lamp swing', () => {
  for (const hz of [20, 30, 60, 90, 120]) {
    const pulse = new Pulse(1)
    const start = 30 + 1 / hz
    pulse.setCue({ kind: 'effect', action: 'attack', by: 0 }, start, false)
    let last = 0
    let returning = false
    for (let frame = 0; frame <= hz; frame++) {
      const now = start + frame / hz
      const push = pulse.recoil(now, 82)
      assert.equal(pulse.recoil(now, 67, Math.PI / 2), push)
      assert.equal(pulse.recoil(now, 56), push)
      assert.equal(pulse.recoil(now, 9), push)
      assert.ok(push >= 0)
      if (push < last) returning = true
      if (returning) assert.ok(push <= last)
      last = push
    }
    assert.equal(pulse.recoil(start, 82), 0)
    assert.ok(pulse.recoil(start + 0.14, 82) > 0.3)
    assert.equal(pulse.recoil(start + 0.65, 82), 0)
    assert.ok(!pulse.moving(start + 0.65))
  }
})

test('explosions keep their oscillation and reduced motion silences all recoil', () => {
  const pulse = new Pulse(1)
  pulse.setCue({ kind: 'explosion', by: 1 }, 2, false)
  const axis = Array.from({ length: 20 }, (_, frame) => pulse.recoil(2.6 + frame / 60, 82))
  assert.ok(Math.min(...axis) < 0 && Math.max(...axis) > 0)
  pulse.setCue({ kind: 'effect', action: 'attack', by: 0 }, 3, true)
  assert.equal(pulse.recoil(3.14, 82), 0)
})

test('resuming a hidden or reduced-motion scene never replays its last cue', () => {
  const pulse = new Pulse(1)
  const blast = { kind: 'explosion', by: 1 } as const
  pulse.setCue(blast, 1, false)
  assert.ok(pulse.impact(1.7) > 0)
  pulse.reset()
  pulse.setCue(blast, 1.8, false)
  assert.equal(pulse.impact(2.5), 0)
  const shuffle = { kind: 'effect', action: 'shuffle', by: 0 } as const
  pulse.setCue(shuffle, 3, false)
  pulse.setCue(shuffle, 3.1, true)
  pulse.setCue(shuffle, 3.2, false)
  assert.ok(!pulse.moving(3.3))
})
