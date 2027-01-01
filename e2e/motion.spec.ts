import { action, button, center, deck, expect, phase, tap, test, tile } from './table'

test('a faster opponent cannot interrupt the local draw or hide the next phase', async ({ table }) => {
  const { first, second } = await table.deal(deck(2, { vision: 9 }))
  for (const [owner, rival] of [
    [first, second],
    [second, first],
  ]) {
    const p = owner.page
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await rival.page.emulateMedia({ reducedMotion: 'reduce' })
    await action(p, '摸牌').tap()
    await expect.poll(() => owner.cue?.kind).toMatch(/draw|danger/)
    if (owner.game.phase.kind === 'danger') {
      await action(p, '拆解').tap()
      await tap(p, '底部')
      await tap(p, '放回')
      continue
    }
    const flight = tile(p, 'vision').locator('.draw-flight')
    const moving = await flight.evaluateHandle((el) => {
      const animation = el.getAnimations()[0]
      animation.pause()
      animation.currentTime = Number(animation.effect!.getTiming().duration) * 0.7
      return { el, animation }
    })
    await rival.play('vision')
    await phase(p, 'vision')
    expect(await moving.evaluate(({ el }) => el.isConnected)).toBe(true)
    await expect(flight).toBeVisible()
    await expect(p.locator('.vision.away img:not(.reverse)')).toHaveCount(0)
    await moving.evaluate(({ animation }) => animation.play())
    await expect(tile(p, 'vision').locator('.stack-count')).toHaveText('×2')
    await expect(flight).toHaveCount(0)
    await moving.dispose()
    return
  }
  throw new Error('The sole bomb was moved to the bottom, so the next draw must be safe')
})

test('collecting a vision returns the bottom card first without disclosing its face', async ({
  table,
}) => {
  const { first, second } = await table.deal(deck(2, { vision: 4 }))
  await first.play('vision')
  const p = first.page
  await expect(action(p, '收好')).toBeEnabled()
  const departures = await p.evaluateHandle(() => {
    const order: number[] = []
    const observer = new MutationObserver(() => {
      const cards = document.querySelectorAll('.vision.gathering .foresight')
      if (!cards.length || order.length) return
      for (const el of cards) order.push(el.getAnimations()[0].effect!.getTiming().delay!)
      observer.disconnect()
    })
    observer.observe(document.querySelector('main.game')!, { subtree: true, attributes: true })
    return order
  })
  await action(p, '收好').tap()
  await phase(p, 'turn')
  const delays = await departures.jsonValue()
  expect(delays).toHaveLength(3)
  expect(delays[2]).toBe(0)
  expect(delays[1]).toBeGreaterThan(delays[2])
  expect(delays[0]).toBeGreaterThan(delays[1])
  await expect(second.page.locator('.vision img:not(.reverse)')).toHaveCount(0)
  await expect(p.locator('.vision')).toHaveCount(0)
})

test('a return starts at the selected gap only on the owner’s screen', async ({ table }) => {
  const { first, second } = await table.deal(deck(1, { bomb: 4 }))
  const publicStarts: string[] = []
  for (const [owner, rival] of [
    [first, second],
    [second, first],
  ]) {
    const p = owner.page
    await action(p, '摸牌').tap()
    await action(p, '拆解').tap()
    await expect(p.getByLabel('放回深度')).toBeEnabled()
    const slot = p.locator('.bomb-slot')
    if (owner === first) {
      const top = await center(slot)
      const travel = (await p.locator('.cut-stack').boundingBox())!.height
      await tap(p, '底部')
      await expect.poll(async () => Math.abs((await center(slot)).y - top.y - travel)).toBeLessThan(0.1)
    }
    const from = await center(slot.locator('img'))
    await tap(p, '放回')
    await Promise.all([phase(p, 'turn'), phase(rival.page, 'turn')])
    for (const page of [p, rival.page]) {
      const { x, y, transform } = await page.locator('.return-bomb').evaluate((el) => {
        const effect = el.getAnimations()[0].effect as KeyframeEffect
        const transform = String(effect.getKeyframes()[0].transform)
        const matrix = new DOMMatrix(transform)
        return { x: matrix.m41, y: matrix.m42, transform }
      })
      if (page === p) expect(Math.hypot(x - from.x, y - from.y)).toBeLessThan(1)
      else publicStarts.push(transform)
    }
    expect(rival.cue).toEqual({ kind: 'placed', by: owner.room!.me })
  }
  expect(publicStarts[0]).toBe(publicStarts[1])
})

test('a rematch request leaves the other player’s explosion in progress', async ({ table }) => {
  const { first, second } = await table.deal(deck(2, { skip: 2 }))
  for (const { page } of [first, second]) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }
  for (const { page } of [first, second]) {
    await action(page, '摸牌').tap()
    await action(page, '拆解').tap()
    await tap(page, '放回')
  }
  const p = first.page
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await action(p, '摸牌').tap()
  await expect(p.locator('.blast')).toBeVisible()
  await expect(button(p, '牌局菜单')).toBeDisabled()
  await expect(tile(p, 'skip')).toHaveAttribute('aria-disabled', 'true')
  const blast = await p.locator('.blast').elementHandle()
  await tap(second.page, '再来一局')
  await expect.poll(() => first.room?.players[second.room!.me]?.ready).toBe(true)
  expect(await blast!.evaluate((el) => el.isConnected)).toBe(true)
  await expect(p.locator('.result h1')).toHaveText('败局')
  await expect(p.locator('.finished .seat.ready')).toHaveText(/已准备/)
  await p.reload()
  await expect(p.locator('.result h1')).toHaveText('败局')
  await expect(p.locator('.blast, .plate-menu')).toHaveCount(0)
})

test('a slow vision return outlives its nominal duration without delaying the next move', async ({
  table,
}) => {
  const { first } = await table.deal(deck(2, { vision: 4 }))
  const p = first.page
  await first.play('vision')
  await expect(action(p, '收好')).toBeEnabled()
  const stock = first.game.stockSize
  const last = await p
    .locator('.foresight')
    .first()
    .evaluateHandle((el) => {
      const observer = new MutationObserver(() => {
        if (!el.closest('.gathering')) return
        const animation = el.getAnimations()[0]
        animation.playbackRate = 0.15
        observer.disconnect()
      })
      observer.observe(el.closest('.vision')!, { attributes: true })
      return el
    })
  await action(p, '收好').tap()
  await action(p, '摸牌').tap()
  await expect.poll(() => first.game.stockSize).toBe(stock - 1)
  // The original 310 ms timer and its fixed fallback have both passed
  // while the last card is still between the table and the stock.
  await last.evaluate(async (el) => {
    const flight = el.getAnimations()[0]
    while (el.isConnected && Number(flight.currentTime) < 190) await new Promise(requestAnimationFrame)
  })
  expect(await last.evaluate((el) => el.isConnected)).toBe(true)
  await expect(p.locator('.vision')).toHaveCount(0)
  await last.dispose()
})

test('switching to reduced motion mid-transfer settles the stack and never replays it', async ({
  table,
}) => {
  const { first } = await table.deal(deck(4, { hook: 6 }))
  const p = first.page
  await first.play('hook')
  await p.locator('.rack.blind .tile').first().tap()
  await action(p, '抽取').tap()
  const flight = p.locator('.tile.arriving .draw-flight')
  await flight.evaluate((el) => {
    const a = el.getAnimations()[0]
    a.pause()
    a.currentTime = 265
  })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await expect(action(p, '摸牌')).toBeEnabled()
  await expect(p.locator('.received .stack-count')).toHaveText(/×[23]/)
  await expect(p.locator('.arriving')).toHaveCount(0)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(p.locator('.draw-flight')).toHaveCount(0)
  await expect(p.locator('.tile.dealing')).toHaveCount(0)
  await expect(action(p, '摸牌')).toBeEnabled()
})
