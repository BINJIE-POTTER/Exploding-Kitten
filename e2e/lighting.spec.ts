import type { Locator } from '@playwright/test'
import { faceUrl } from '../client/assets'
import { fullTable, sameHands } from './positions'
import { action, center, deck, expect, phase, tap, test, tile } from './table'

test('the attack warning lasts through a disarm, reconnection and the final owed turn', async ({
  table,
}) => {
  const { first, second } = await table.deal(deck(2, { attack: 2 }))
  const p = second.page
  const glow = p.locator('.attack-glow')
  const light = (side: '::before' | '::after') =>
    glow.evaluate((el, pseudo) => {
      const style = getComputedStyle(el, pseudo)
      return { name: style.animationName, state: style.animationPlayState, opacity: +style.opacity }
    }, side)
  await expect(glow).toBeHidden()
  await first.play('attack')
  await expect(glow).toBeVisible()
  await expect(glow).toHaveCSS('pointer-events', 'none')
  await expect(p.locator('.debt.mine')).toHaveText('× 2')
  await expect(first.page.locator('.attack-glow')).toBeHidden()
  for (const side of ['::before', '::after'] as const) {
    expect(await light(side)).toMatchObject({ name: 'attack-pulse', state: 'running' })
  }
  await action(p, '摸牌').tap()
  await phase(p, 'danger')
  await expect(glow).toBeVisible()
  const defuse = tile(p, 'defuse')
  await expect(action(p, '拆解')).toBeEnabled()
  await defuse.tap()
  await expect(defuse).toHaveAttribute('aria-pressed', 'true')
  await defuse.tap()
  await expect(defuse).toHaveAttribute('aria-pressed', 'false')
  await action(p, '拆解').tap()
  await phase(p, 'place')
  await expect(glow).toBeVisible()
  const cover = p.locator('.placement')
  const level = (el: Element) => Number(getComputedStyle(el).zIndex)
  expect(await glow.evaluate(level)).toBeGreaterThan(await cover.evaluate(level))
  await tap(p, '放回')
  await expect(p.locator('.debt.mine')).toHaveText('× 1')
  await p.reload()
  await expect(p.locator('main .sr-only')).toContainText('你被攻击了，还剩 1 个回合')
  await expect(glow).toBeVisible()
  await p.emulateMedia({ reducedMotion: 'reduce' })
  for (const side of ['::before', '::after'] as const) {
    await expect.poll(async () => (await light(side)).name).toBe('none')
    expect((await light(side)).opacity).toBeGreaterThan(0)
  }
  await expect(glow.locator('i').first()).toBeHidden()
  await action(p, '摸牌').tap()
  await expect(p.locator('.result h1')).toHaveText('败局')
  await expect(glow).toHaveCount(0)
  await expect(first.page.locator('.attack-glow')).toHaveCount(0)
})

function trackFades(glow: Locator) {
  return glow.evaluateHandle((el) => {
    const levels: number[] = []
    el.addEventListener('transitionend', (event) => {
      if (event.target === el && (event as TransitionEvent).propertyName === 'opacity')
        levels.push(Number(getComputedStyle(el).opacity))
    })
    return levels
  })
}

test('passing an attack back twice hands off the red light once per hit', async ({ table }) => {
  const { first, second } = await table.deal(deck(3, { attack: 4 }))
  const a = first.page.locator('.attack-glow')
  const b = second.page.locator('.attack-glow')
  const [left, right] = await Promise.all([trackFades(a), trackFades(b)])
  for (const [index, player] of [first, second, first].entries()) {
    const next = player === first ? second : first
    await player.play('attack')
    await expect(next.page.locator('.debt.mine')).toHaveText('× ' + (index + 1) * 2)
    await expect(next.page.locator('.attack-glow')).toHaveCSS('opacity', '1')
    await expect(player.page.locator('.attack-glow')).toBeHidden()
    await expect(action(next.page, '摸牌')).toBeEnabled()
  }
  await expect.poll(() => left.jsonValue()).toEqual([1, 0])
  await expect.poll(() => right.jsonValue()).toEqual([1, 0, 1])
  await Promise.all([left.dispose(), right.dispose()])
})

test('finishing both owed turns clears the attack light for both players', async ({ table }) => {
  // The stock contains a single bomb and a defuse. Put the bomb last if drawn first.
  const { first, second } = await table.deal(deck(2, { attack: 2, defuse: 3 }))
  const p = second.page
  const glow = p.locator('.attack-glow')
  const fades = await trackFades(glow)
  await first.play('attack')
  for (const turns of [2, 1]) {
    await expect(p.locator('.debt.mine')).toHaveText('× ' + turns)
    await expect(glow).toBeVisible()
    const remaining = second.game.stockSize
    await action(p, '摸牌').tap()
    await expect.poll(() => second.game.stockSize).toBe(remaining - 1)
    if (second.game.phase.kind === 'danger') {
      await action(p, '拆解').tap()
      if (second.game.stockSize) await tap(p, '底部')
      await tap(p, '放回')
    }
  }
  await expect(action(first.page, '摸牌')).toBeEnabled()
  await expect(glow).toBeHidden()
  // Using one of two turns must not restart the light or drop a fade.
  await expect.poll(() => fades.jsonValue()).toEqual([1, 0])
  await fades.dispose()
  await expect
    .poll(() =>
      glow.evaluate((el) => el.getAnimations({ subtree: true }).some((a) => a.playState === 'running')),
    )
    .toBe(false)
  await expect(first.page.locator('.attack-glow')).toBeHidden()
  await expect(p.locator('.debt')).toHaveCount(0)
})

test('a lifted stack never intercepts the next tap on a neighbour', async ({ table }) => {
  const { first } = await table.position(
    sameHands(['vision', 'vision', 'skip', 'skip', 'attack', 'attack']),
  )
  const p = first.page
  const cards = ['vision', 'skip', 'attack'] as const
  const points = await Promise.all(cards.map((id) => center(tile(p, id))))
  const selection = p.locator('.selection button')
  let initial
  for (const i of [0, 1, 2, 1, 0, 2, 0, 1, 2, 1, 0, 2]) {
    const { x, y } = points[i]
    await p.touchscreen.tap(x, y)
    await expect(selection.locator('img')).toHaveAttribute('src', faceUrl(cards[i]))
    const position = await selection.boundingBox()
    initial ??= position
    expect(position).toEqual(initial)
    await expect(p.locator('.inspection')).toHaveCount(0)
  }
})

test('interrupting a combo reverses the existing light without changing the print', async ({
  table,
}) => {
  const { first } = await table.position(sameHands(['vision', 'vision', 'skip', 'skip', 'skip']))
  const p = first.page
  await tile(p, 'skip').tap()
  const lamp = tile(p, 'vision').locator('.card-light')
  await expect(lamp).toHaveCSS('opacity', '1')
  const sample = await lamp.evaluate(async (light) => {
    const card = light.closest('.tile')!
    const surface = card.querySelector('.surface')!
    const print = surface.querySelector('img.front')!
    const skip = document.querySelector<HTMLButtonElement>('.tile[data-face=skip]')!
    const undo = document.querySelector<HTMLButtonElement>('.left-tool')!
    const read = () => +getComputedStyle(light).opacity
    skip.click()
    await Promise.resolve()
    const active = light.getAnimations()[0]
    active.pause()
    active.currentTime = 0.36 * Number(active.effect!.getTiming().duration)
    const before = read()
    undo.click()
    await Promise.resolve()
    return {
      before,
      after: read(),
      same: light.isConnected && print.isConnected,
      animations: light.getAnimations().length,
    }
  })
  expect(sample.same).toBe(true)
  expect(sample.before).toBeGreaterThan(0.1)
  expect(sample.before).toBeLessThan(0.9)
  expect(Math.abs(sample.after - sample.before)).toBeLessThan(0.08)
  expect(sample.animations).toBe(1)
  await expect(lamp).toHaveCSS('opacity', '1')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await tile(p, 'skip').tap()
  await expect(lamp).toHaveCSS('opacity', '0')
  await tap(p, '撤回上一张')
  await expect(lamp).toHaveCSS('opacity', '1')
  await expect(action(p, '出牌')).toBeEnabled()
})

test('inspecting an unavailable card keeps its shadow, the stock and the action steady', async ({
  table,
}) => {
  const { first } = await table.deal(deck(2, { skip: 2 }))
  const p = first.page
  const card = tile(p, 'defuse')
  const { x, y } = await center(card)
  await p.mouse.move(x, y)
  await p.mouse.down()
  await expect(p.locator('.inspection .detail')).toBeVisible()
  await expect(card).toHaveClass(/aim/)
  await expect(card.locator('.card-light')).toHaveCSS('opacity', '0')
  const shade = await card
    .locator('.surface')
    .evaluate((el) => ['::before', '::after'].map((part) => getComputedStyle(el, part).opacity))
  expect(shade).toEqual(['0', '1'])
  await expect(p.locator('.stock')).toHaveAttribute('data-ready', 'true')
  await expect(action(p, '摸牌')).toBeDisabled()
  await expect(action(p, '摸牌')).toHaveCSS('opacity', '1')
  await p.mouse.up()
  await expect(action(p, '摸牌')).toBeEnabled()
  await expect(p.locator('.selection')).toHaveCount(0)
})

test('a full two-row hand keeps its prints through rapid combos and a turn change', async ({
  table,
}, info) => {
  const { first } = await table.position(fullTable())
  const p = first.page
  await expect(p.locator('.hand .tile')).toHaveCount(12)
  await tile(p, 'candle').tap()
  const point = await center(tile(p, 'moon'))
  const sample = await p.locator('.rack.hand').evaluateHandle((hand) => {
    const faces = [...hand.querySelectorAll<HTMLImageElement>('img.front')]
    const lights = [...hand.querySelectorAll('.card-light')]
    let missing = 0,
      queued = 0,
      frame = 0
    const gaps: number[] = []
    let last = 0
    const tick = (t: number) => {
      if (last) gaps.push(t - last)
      last = t
      if (faces.some((img) => !img.isConnected || !img.complete || !img.naturalWidth)) missing++
      if (lights.some((el) => !el.isConnected || el.getAnimations().length > 1)) queued++
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      return { missing, queued, gaps }
    }
  })
  const attack = tile(p, 'attack')
  for (let i = 0; i < 12; i++) {
    await p.touchscreen.tap(point.x, point.y)
    await expect(attack).toHaveClass(i % 2 ? /playable/ : /muted/)
  }
  await tap(p, '撤回上一张')
  // A new copy of this face has its own light while flying into the stack.
  const restingLight = attack.locator('.surface > .card-light')
  await expect(restingLight).toHaveCSS('opacity', '1')
  await action(p, '摸牌').tap()
  await expect(restingLight).toHaveCSS('opacity', '0')
  const { missing, queued, gaps } = await sample.evaluate((finish) => finish())
  await sample.dispose()
  // Compare timing on the same device. CI scheduling can vary widely.
  await info.attach('hand-frame-gaps-ms', {
    body: JSON.stringify(gaps),
    contentType: 'application/json',
  })
  expect(missing).toBe(0)
  expect(queued).toBe(0)
})
