import { faceUrl } from '../client/assets'
import { countOf } from '../shared/cards'
import { sameHands } from './positions'
import { action, deck, expect, phase, test, tile } from './table'

test('passing the seventh stack changes both rows without replacing or jumping a print', async ({
  table,
}) => {
  // The only hook is in one of the two hands. Name it from the other
  // side so one hand opens a second row while the other closes it.
  const { first, second } = await table.position({
    hands: [
      ['defuse', 'vision', 'shuffle', 'skip', 'skip', 'attack', 'candle', 'hook'],
      ['defuse', 'vision', 'shuffle', 'skip', 'skip', 'skip', 'skip', 'attack', 'candle'],
    ],
    stock: ['bomb'],
  })
  const [receiver, giver] = first.game.hand.includes('hook') ? [second, first] : [first, second]
  if (giver === first) await first.play('skip')
  await expect(action(receiver.page, '摸牌')).toBeEnabled()
  await receiver.play('skip', 3, '点名')
  await tile(receiver.page, 'hook', 'name').tap()
  await expect(action(receiver.page, '点名')).toBeEnabled()
  const tracks = await Promise.all(
    [receiver, giver].map(async ({ page }, side) => {
      await expect(page.locator('.rack.hand .tile')).toHaveCount(6 + side)
      return tile(page, 'attack').evaluateHandle((el) => {
        const print = el.querySelector<HTMLImageElement>('img.front')!
        const before = el.getBoundingClientRect()
        // Seek at the mutation, independent of the host's frame rate.
        const samples: { moved: number; layout: string[] }[] = []
        const observer = new MutationObserver(() => {
          observer.disconnect()
          const slide = el.getAnimations()[0]
          if (!slide) return
          const { delay = 0, duration } = slide.effect!.getComputedTiming()
          slide.pause()
          for (const t of [0, 0.5, 1]) {
            slide.currentTime = delay + t * Number(duration)
            const box = el.getBoundingClientRect()
            const style = getComputedStyle(el)
            samples.push({
              moved: Math.hypot(box.x - before.x, box.y - before.y),
              layout: [style.left, style.top, style.width],
            })
          }
          slide.finish()
        })
        observer.observe(el.parentElement!, { childList: true })
        return () => ({ samples, retained: print.isConnected && print.naturalWidth > 0 })
      })
    }),
  )
  await action(receiver.page, '点名').tap()
  for (const [side, track] of tracks.entries()) {
    const { page } = side === 0 ? receiver : giver
    await expect(page.locator('.rack.hand .tile')).toHaveCount(7 - side)
    const { samples, retained } = await track.evaluate((result) => result())
    expect(retained).toBe(true)
    expect(samples).toHaveLength(3)
    const [start, middle, end] = samples
    expect(start.moved).toBeLessThan(1)
    expect(middle.moved).toBeGreaterThan(10)
    expect(middle.moved).toBeLessThan(end.moved)
    expect(start.layout).toEqual(end.layout)
    expect(middle.layout).toEqual(end.layout)
    await track.dispose()
  }
})

test('blind transfers reveal only the selected card and land inside its existing hand stack', async ({
  table,
}) => {
  // Both players have one defuse and three hooks. Either result joins an existing stack.
  const { first, second } = await table.deal(deck(4, { hook: 6 }))
  const a = first.page
  const b = second.page
  for (const reduced of [false, true]) {
    if (reduced) {
      for (const page of [a, b]) await page.emulateMedia({ reducedMotion: 'reduce' })
    }
    // A blind choice expands its own area. The retained hand must never
    // briefly take on the choice rack's geometry or lose a decoded print.
    const hand = await tile(a, 'defuse')
      .locator('.front')
      .evaluateHandle((el) => {
        const rack = el.closest<HTMLElement>('.rack')!
        const initial = rack.getBoundingClientRect()
        let shift = 0,
          frame: number
        function sample() {
          const box = rack.getBoundingClientRect()
          shift = Math.max(shift, Math.abs(box.y - initial.y), Math.abs(box.height - initial.height))
          frame = requestAnimationFrame(sample)
        }
        sample()
        return () => {
          cancelAnimationFrame(frame)
          return { shift, retained: el.isConnected && (el as HTMLImageElement).naturalWidth > 0 }
        }
      })
    await first.play('hook')
    await Promise.all([phase(a, 'blind'), phase(b, 'blind')])
    await expect(a.locator('.rack.hand')).toHaveAttribute('aria-hidden', 'true')
    const before = first.game.hand
    const source = second.game.hand
    const card = source[1]
    await a.locator('.rack.blind .tile').nth(1).tap()
    await expect(a.locator('.rack.blind img:not([src="/cards/back.webp"])')).toHaveCount(0)
    await expect(a.locator('.take-center img')).toHaveAttribute('src', faceUrl('back'))
    await action(a, '抽取').tap()
    await Promise.all([phase(a, 'turn'), phase(b, 'turn')])
    expect(first.cue).toMatchObject({ kind: 'taken', how: 'blind', card, miss: false })
    expect(second.cue).toEqual(first.cue)
    expect(first.game.hand).toEqual([...before, card])
    expect(second.game.hand).toEqual(source.filter((_, i) => i !== 1))

    const stack = tile(a, card)
    const flights = [stack.locator('.draw-flight'), b.locator('.taken-away')]
    await Promise.all(
      flights.map(async (flight) => {
        if (reduced) {
          await expect(flight).toHaveCount(0)
          return
        }
        await expect(flight.page().locator('.draw-flight, .taken-away')).toHaveCount(1)
        const images = flight.locator('img')
        await expect(images).toHaveCount(2)
        const urls = await images.evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src')))
        expect(urls).toContain(faceUrl('back'))
        expect([faceUrl(card), faceUrl(card, true)]).toContain(
          urls.find((url) => url !== faceUrl('back')),
        )
        const moved = await flight.evaluate((el) =>
          el.getAnimations({ subtree: true }).some((animation) => {
            const frames = (animation.effect as KeyframeEffect).getKeyframes()
            const path = frames.map((frame) => frame.transform).filter(Boolean)
            return path.length > 1 && path[0] !== path.at(-1)
          }),
        )
        expect(moved).toBe(true)
        if (flight.page() === b) {
          // A rival's fan gains the new back on landing, not at takeoff.
          await expect(b.locator('.still-fan img')).toHaveCount(before.length)
        }
        await expect(flight).toHaveCount(0)
      }),
    )
    await expect(stack.locator('.received')).toBeVisible()
    await expect(stack.locator('.received')).toHaveCSS('animation-name', 'none')
    await expect(stack.locator('.stack-count')).toHaveText('×' + (countOf(before, card) + 1))
    await expect(b.locator('.received')).toHaveCount(0)
    await expect(b.locator('.still-fan img')).toHaveCount(before.length + 1)
    expect(await hand.evaluate((finish) => finish())).toEqual({ shift: 0, retained: true })
    await hand.dispose()
  }
})

test('the incoming stock card is behind its right neighbour before reaching its slot', async ({
  table,
}) => {
  // Deal out all ordinary cards. The stock has only defuses and one bomb.
  const { first, second } = await table.position(
    sameHands(['vision', 'shuffle', 'attack', 'hook', 'candle'], ['defuse', 'bomb', 'defuse']),
  )
  for (const { page } of [first, second]) {
    await action(page, '摸牌').tap()
    await expect(page.locator('.draw-flight')).toHaveCount(1)
    if (await page.locator('.threat').count()) {
      await action(page, '拆解').tap()
      await page.getByRole('button', { name: '底部', exact: true }).tap()
      await page.getByRole('button', { name: '放回', exact: true }).tap()
      continue
    }
    const flight = tile(page, 'defuse').locator('.draw-flight')
    await expect(flight).toHaveCount(1)
    const overlap = await flight.evaluate(async (el: HTMLElement) => {
      // Seek to the last part of the slide, then sample the actual browser paint order.
      const animation = el.getAnimations()[0]
      animation.pause()
      animation.currentTime = Number(animation.effect!.getTiming().duration) * 0.91
      await new Promise(requestAnimationFrame)
      const next = el.closest('.tile')!.nextElementSibling!
      el.style.pointerEvents = 'auto'
      const a = el.getBoundingClientRect()
      const b = next.getBoundingClientRect()
      const left = Math.max(a.left, b.left)
      const right = Math.min(a.right, b.right)
      let points = 0
      let covered = 0
      for (let y = Math.max(a.top, b.top); y < Math.min(a.bottom, b.bottom); y += 6) {
        for (let x = left; x < right; x += 4) {
          const stack = document.elementsFromPoint(x, y)
          const front = stack.indexOf(next)
          const back = stack.indexOf(el)
          if (front < 0 || back < 0) continue
          points++
          if (front < back) covered++
        }
      }
      el.style.removeProperty('pointer-events')
      animation.play()
      return { points, covered }
    })
    expect(overlap.points).toBeGreaterThan(0)
    expect(overlap.covered).toBe(overlap.points)
    await expect(flight).toBeHidden()
    const next = page === first.page ? second : first
    await action(next.page, '摸牌').tap()
    // A new move must remove both parts of the previous arrival, even when
    // the next card belongs to the other player.
    await expect(page.locator('.received')).toHaveCount(0)
    await expect(tile(page, 'defuse').locator('.surface')).toHaveCount(1)
    return
  }
  throw new Error('Expected a safe draw after the only bomb was put back at the bottom')
})
