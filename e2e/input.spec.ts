import { faceUrl } from '../client/assets'
import { fullTable, openingBomb } from './positions'
import { expect, test, action, tap, tile, phase, deck, center } from './table'

test('a single raised card toggles off on the same tap point without playing a move', async ({
  table,
}) => {
  const { first } = await table.deal(deck(2, { shuffle: 2 }))
  const p = first.page
  const card = tile(p, 'shuffle')
  const point = await center(card)
  const revision = first.room!.revision
  for (let i = 0; i < 3; i++) {
    await p.touchscreen.tap(point.x, point.y)
    await expect(card).toHaveAttribute('aria-pressed', 'true')
    await expect(card).toHaveAttribute('aria-disabled', 'false')
    await expect(action(p, '出牌')).toBeEnabled()
    await expect(action(p, '撤回上一张')).toBeEnabled()
    await expect(action(p, '清空选择')).toHaveCount(0)
    await expect(p.locator('.combo-hint')).toHaveCount(0)
    await p.touchscreen.tap(point.x, point.y)
    await expect(card).toHaveAttribute('aria-pressed', 'false')
    await expect(p.locator('.selection, .tip, .inspection')).toHaveCount(0)
    await expect(action(p, '摸牌')).toBeEnabled()
  }
  await card.press('Enter')
  await expect(action(p, '出牌')).toBeEnabled()
  await card.press('Space')
  await expect(action(p, '摸牌')).toBeEnabled()
  expect(first.room!.revision).toBe(revision)
  expect(first.game.pile).toEqual([])
})

test('tapping a stack displays its full print on the first frame without a preview', async ({
  table,
}) => {
  const { first } = await table.deal(deck(4, { candle: 6 }))
  const p = first.page
  const { x, y } = await center(tile(p, 'candle'))
  const log = await p.evaluateHandle(() => {
    let previews = 0
    let ready: boolean | undefined
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        for (const node of change.addedNodes) {
          if (node instanceof Element && node.matches('.inspection')) previews++
        }
      }
      const img = document.querySelector<HTMLImageElement>('.selection img')
      if (img && ready === undefined)
        requestAnimationFrame(() => {
          ready = img.complete && img.naturalWidth > 0
        })
    })
    observer.observe(document.querySelector('.game')!, { subtree: true, childList: true })
    return () => {
      observer.disconnect()
      return { previews, ready }
    }
  })
  for (let i = 1; i <= 3; i++) {
    await p.touchscreen.tap(x, y)
    await expect(p.locator('.selection button')).toHaveCount(i)
  }
  await expect(action(p, '点名')).toBeEnabled()
  expect(await log.evaluate((finish) => finish())).toEqual({ previews: 0, ready: true })
  await log.dispose()
})

test('unplayable cards keep their explanation centred across taps and still support inspection', async ({
  table,
}) => {
  const { first } = await table.deal(deck(2, { moon: 2 }))
  const a = first.page
  const tip = a.locator('.tip')
  const defuse = await center(tile(a, 'defuse'))
  for (const card of ['moon', 'defuse', 'defuse'] as const) {
    const { x, y } = await center(tile(a, card))
    await a.mouse.move(x, y)
    await a.mouse.down()
    await expect(a.locator('.inspection')).toHaveCount(0)
    await a.mouse.up()
    await expect(tip).toHaveText(
      card === 'moon' ? '还差一张相同的猫牌，或凑齐五种猫' : '摸到炸弹时使用',
    )
    const positions = await tip.evaluate((el) => {
      const anim = el.getAnimations()[0]
      return [0, 0.5, 1].map((p) => {
        if (anim) anim.currentTime = Number(anim.effect!.getComputedTiming().endTime) * p
        const box = el.getBoundingClientRect()
        return [Math.round(box.x + box.width / 2 - innerWidth / 2), Math.round(box.y + box.height / 2)]
      })
    })
    expect(positions).toEqual(Array(3).fill([0, positions[0][1]]))
  }
  await a.mouse.move(defuse.x, defuse.y)
  await a.mouse.down()
  await expect(a.locator('.inspection .detail')).toContainText('只有你知道放在哪儿')
  await a.mouse.up()
  await expect(a.locator('.selection')).toHaveCount(0)
})

test('losing and restoring a WebGL context preserves a live turn and both stacks', async ({
  table,
}) => {
  const { first, second } = await table.deal(deck(2, { skip: 2 }))
  const a = first.page,
    canvas = a.locator('canvas')
  const signal = await canvas.evaluateHandle((el: HTMLCanvasElement) =>
    el.getContext('webgl2')!.getExtension('WEBGL_lose_context'),
  )
  await signal.evaluate((ext) => ext!.loseContext())
  await expect(a.locator('.fallback img')).toBeVisible()
  await expect(a.locator('.stock img')).toBeVisible()
  await expect(a.locator('.still-fan')).toBeVisible()
  await first.play('skip')
  await phase(a, 'turn')
  await expect(a.locator('.pile img')).toHaveAttribute('src', faceUrl('skip'))
  await signal.evaluate((ext) => ext!.restoreContext())
  await expect(a.locator('.fallback')).toHaveCount(0)
  await expect(canvas).toBeVisible()
  await expect(action(second.page, '摸牌')).toBeEnabled()
  expect(first.game.pile).toEqual(['skip'])
})

test('placement depth and precise step buttons stay private during a refresh', async ({ table }) => {
  const { first, second } = await table.position(openingBomb(8))
  const a = first.page,
    b = second.page
  const latePrints: string[] = []
  a.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/cards/')) latePrints.push(path)
  })
  await action(a, '摸牌').tap()
  await action(a, '拆解').tap()
  const slider = a.getByLabel('放回深度')
  await expect(slider).toBeEnabled()
  const box = (await slider.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await a.mouse.move(x, box.y + 6)
  await a.mouse.down()
  await a.mouse.move(x, y, { steps: 8 })
  await expect(slider).toHaveValue('4')
  await expect(a.locator('.placement output')).toHaveText('从上往下，第 5 张是炸弹')
  await expect
    .poll(async () => Math.abs((await center(a.locator('.bomb-slot img'))).y - y))
    .toBeLessThan(2)
  await a.mouse.move(x, box.y + box.height - 2)
  await a.mouse.up()
  await expect(slider).toHaveValue('8')
  // The top face sits above the first card edge.
  const edges = (await a.locator('.cut-stack').boundingBox())!
  await a.touchscreen.tap(x, edges.y - 12)
  await expect(slider).toHaveValue('0')
  await tap(a, '底部')
  await slider.press('ArrowUp')
  await expect(slider).toHaveValue('7')
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  await tap(a, '底部')
  await expect(a.getByLabel('放回深度')).toHaveValue('8')
  await tap(a, '向上移一张')
  await expect(a.locator('.placement output')).toContainText('第 8 张')
  await tap(a, '顶部')
  await tap(a, '向下移一张')
  await expect(a.getByLabel('放回深度')).toHaveValue('1')
  await b.reload()
  await phase(b, 'place')
  expect(second.game.phase).toEqual({ kind: 'place' })
  await expect(b.locator('.placement')).toHaveCount(0)
  await tap(a, '放回')
  await phase(b, 'turn')
  await expect(action(b, '摸牌')).toBeEnabled()
  expect(latePrints).toEqual([])
  expect(second.game.stockSize).toEqual(9)
  expect(second.cue).toEqual({ kind: 'placed', by: first.room!.me })
})

test('a lost drag or a changed viewport restores the last confirmed depth', async ({ table }) => {
  const { first, second } = await table.position(openingBomb(69))
  const p = first.page
  await action(p, '摸牌').tap()
  await action(p, '拆解').tap()
  const slider = p.getByLabel('放回深度')
  await tap(p, '底部')
  const cut = p.locator('.deck-cut')
  for (const interrupt of [
    () => p.evaluate(() => window.dispatchEvent(new Event('blur'))),
    () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))),
    () => p.setViewportSize({ width: 375, height: 667 }),
  ]) {
    await expect(p.locator('.depth-marker')).toHaveText('底')
    const mid = await center(slider)
    await p.mouse.move(mid.x, mid.y)
    await p.mouse.down()
    await expect(cut).toHaveAttribute('data-dragging', 'true')
    await expect(slider).not.toHaveValue('69')
    await interrupt()
    await expect(cut).not.toHaveAttribute('data-dragging', 'true')
    // A trailing release at the old coordinates must not commit an interrupted drag.
    await p.mouse.up()
    await expect(slider).toHaveValue('69')
    await expect(p.locator('.placement .action')).not.toHaveAttribute('inert')
  }
  await tap(p, '向上移一张')
  await expect(slider).toHaveValue('68')
  await tap(p, '放回')
  await phase(second.page, 'turn')
  expect(second.cue).toEqual({ kind: 'placed', by: first.room!.me })
})

test('the 45-card cut stays between its caption and controls in mobile Safari layouts', async ({
  table,
}) => {
  const { first, second } = await table.position(openingBomb(45))
  const p = first.page
  await p.setViewportSize({ width: 402, height: 709 })
  await action(p, '摸牌').tap()
  await action(p, '拆解').tap()
  const slider = p.getByLabel('放回深度')
  await expect(slider).toBeEnabled()
  await expect(p.locator('.place-content h2')).toHaveText('把炸弹放回牌堆')
  await expect(p.locator('.place-content p')).toContainText('还剩 45 张牌')
  await expect(p.locator('.depth-step button')).toHaveText(['顶部', '上移一张', '下移一张', '底部'])
  // The recording lost the independent translate on projected prints.
  // Reproduce that failure mode and measure the face, not its wrapper.
  await p.addStyleTag({
    content: '.deck-cut img, .deck-cut i::before, .cut-back {translate:none !important}',
  })
  for (const [width, height] of [
    [402, 709],
    [320, 568],
    [667, 375],
  ]) {
    await p.setViewportSize({ width, height })
    const midpoint = await center(slider)
    const travel = (await p.locator('.cut-stack').boundingBox())!.height
    for (const index of [0, 6, 23, 45]) {
      await slider.fill(String(index))
      const target = midpoint.y + (index / 45 - 0.5) * travel
      await expect
        .poll(async () => {
          const print = await center(p.locator('.bomb-slot img'))
          return Math.hypot(print.x - midpoint.x, print.y - target)
        })
        .toBeLessThan(1)
      const aligned = await p.locator('.deck-cut').evaluate((el) => {
        const cut = el.getBoundingClientRect()
        const print = el.querySelector('img')!.getBoundingClientRect()
        const upper = el.querySelector(
          '.cut-stack i:not(.below):has(+ .below), .cut-stack i:not(.below):last-child',
        )
        const lower = el.querySelector('.cut-stack i.below')
        const upperEdge = upper?.getBoundingClientRect().bottom ?? cut.top
        const lowerEdge = lower
          ? lower.getBoundingClientRect().bottom - parseFloat(getComputedStyle(lower, '::before').width)
          : cut.bottom
        return (
          upperEdge <= print.top &&
          lowerEdge >= print.bottom &&
          print.left >= cut.left &&
          print.right <= cut.right
        )
      })
      expect(aligned).toBe(true)
    }
    await expect(p.locator('.place-content .action')).toBeInViewport({ ratio: 1 })
  }
  await expect(second.page.locator('.placement')).toHaveCount(0)
  await tap(p, '放回')
  await phase(second.page, 'turn')
})

test('all 70 depth choices stay aligned on a short phone with reduced motion', async ({ table }) => {
  const { first, second } = await table.position(openingBomb(69))
  const p = first.page
  await p.setViewportSize({ width: 320, height: 462 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await action(p, '摸牌').tap()
  await action(p, '拆解').tap()
  const input = p.getByLabel('放回深度')
  await expect(input).toBeEnabled()
  await expect(input).toHaveAttribute('max', '69')
  await expect(p.locator('.cut-stack i')).toHaveCount(69)
  const report = await input.evaluate(async (el) => {
    const slider = el as HTMLInputElement
    const cut = document.querySelector('.cut-stack')!
    const box = slider.getBoundingClientRect()
    const travel = cut.getBoundingClientRect().height
    const top = box.y + (box.height - travel) / 2
    const print = document.querySelector('.bomb-slot img')!
    const overlay = document.querySelector('.placement')!
    const wrong: number[] = []
    for (let i = 0; i <= 69; i++) {
      if (i) {
        slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
        await Promise.resolve()
      }
      const face = print.getBoundingClientRect()
      // Read on the very same frame. A non-zero CSS transition, even one
      // shorter than a millisecond, can leave the previous cut on screen.
      const y = top + travel * (i / 69)
      if (
        slider.valueAsNumber !== i ||
        cut.querySelectorAll('i:not(.below)').length !== i ||
        Math.abs(face.y + face.height / 2 - y) > 1
      )
        wrong.push(i)
    }
    return { wrong, overflow: overlay.scrollHeight - overlay.clientHeight }
  })
  expect(report.wrong).toEqual([])
  expect(report.overflow).toBeLessThanOrEqual(1)
  await expect(p.locator('.placement output')).toHaveText('最后一张是炸弹（第 70 张）')
  await expect(p.locator('.placement .action')).toBeInViewport({ ratio: 1 })
  await tap(p, '放回')
  await phase(second.page, 'turn')
  expect(second.game.stockSize).toBe(70)
  expect(second.cue).toEqual({ kind: 'placed', by: first.room!.me })
})

test('keyboard input, a mixed hand and the rule sheet stay usable at desktop width', async ({
  table,
}) => {
  const { first } = await table.deal(deck(4, { bell: 6 }))
  const a = first.page
  await a.setViewportSize({ width: 1280, height: 720 })
  const bell = tile(a, 'bell')
  await bell.focus()
  await a.keyboard.press('Enter')
  await a.keyboard.press('Space')
  await expect(action(a, '抽取')).toBeEnabled()
  await a.keyboard.press('Backspace')
  await expect(action(a, '继续选牌')).toBeDisabled()
  await a.keyboard.press('Escape')
  await expect(a.locator('.selection')).toHaveCount(0)
  await a.keyboard.press('ArrowLeft')
  await expect(tile(a, 'defuse')).toBeFocused()
  await tap(a, '查看玩法')
  await expect(a.getByRole('dialog')).toBeVisible()
  await a.keyboard.press('Escape')
  await expect(a.getByRole('dialog')).toHaveCount(0)
  await expect(action(a, '摸牌')).toBeEnabled()
})

test('phone landscape, portrait and short screens keep every kind visible and in reach', async ({
  table,
}) => {
  const { first } = await table.position(fullTable())
  const a = first.page
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [430, 932],
    [844, 390],
    [740, 360],
    [768, 1024],
    [1280, 720],
  ]) {
    await a.setViewportSize({ width, height })
    const cards = a.locator('.rack.hand .tile')
    await expect(cards).toHaveCount(12)
    await expect
      .poll(() =>
        cards.evaluateAll((tiles) => {
          const bar = document.querySelector('.turn-controls')!.getBoundingClientRect()
          return tiles.every((tile) => {
            const r = tile.getBoundingClientRect()
            const x = r.x + r.width / 2,
              y = r.y + r.height / 2
            const hit = document.elementFromPoint(x, y)?.closest('.tile')
            const stackFits = Array.from(tile.querySelectorAll('.under')).every((layer) => {
              const edge = layer.getBoundingClientRect()
              return edge.left >= -1 && edge.right <= innerWidth + 1
            })
            return (
              stackFits &&
              r.left >= -1 &&
              r.right <= innerWidth + 1 &&
              r.top >= 0 &&
              r.bottom <= bar.top + 1 &&
              r.width >= 41 &&
              hit === tile
            )
          })
        }),
      )
      .toBe(true)
    if (width === 844)
      await expect
        .poll(() =>
          cards.evaluateAll(
            (el) => new Set(el.map((e) => Math.round(e.getBoundingClientRect().y / 50))).size,
          ),
        )
        .toBeLessThanOrEqual(2)
    await tile(a, 'hook').tap()
    await expect(a.locator('.selection button')).toHaveAccessibleName('退回抽取')
    if (width === 390) {
      // Switching a single choice in place must not restart its entrance.
      const selected = a.locator('.selection button')
      for (const face of ['vision', 'attack', 'skip', 'hook'] as const) {
        const { x, y } = await center(tile(a, face))
        await a.touchscreen.tap(x, y)
        await expect(selected.locator('img')).toHaveAttribute('src', faceUrl(face))
        const offset = await selected.evaluate((el) =>
          Math.abs(el.getBoundingClientRect().y - el.parentElement!.getBoundingClientRect().y),
        )
        expect(offset).toBeLessThan(1)
      }
    }
    await tap(a, '撤回上一张')
  }
})

test('only available stacks respond to pointer focus, without a hotspot over the table', async ({
  table,
}) => {
  const { first, second } = await table.deal(deck(2, { skip: 2 }))
  const p = first.page
  const deckHit = p.locator('.hit.stock')
  const pileHit = p.locator('.hit.pile')
  await deckHit.hover()
  await expect(deckHit).toHaveAttribute('data-lit', 'true')
  await expect(deckHit).toHaveCSS('background-image', 'none')
  await pileHit.hover()
  await expect(deckHit).not.toHaveAttribute('data-lit', 'true')
  await expect(pileHit).toHaveAttribute('data-lit', 'true')
  await tile(p, 'skip').tap()
  await deckHit.hover()
  await expect(p.locator('.hit[data-lit]')).toHaveCount(0)
  await action(p, '出牌').tap()
  await expect(action(second.page, '摸牌')).toBeEnabled()
  await deckHit.hover()
  await expect(deckHit).not.toHaveAttribute('data-lit', 'true')
})
