import { fullTable, openingBomb } from './positions'
import { faceUrl } from '../client/assets'
import { expect, test, tile, deck, center, action, phase, tap } from './table'

test('a resting finger never flashes a preview, dims a pair or hovers the stock', async ({ table }) => {
  const { first } = await table.deal(deck(4, { candle: 6 }))
  const p = first.page
  const cdp = await p.context().newCDPSession(p)
  const card = tile(p, 'candle')
  const point = await center(card)
  const selected = p.locator('.selection button')
  const stock = p.locator('.hit.stock')
  // Simulate a longer game on a phone. A tap must not re-fetch a table
  // print that was released when the browser collected unused images.
  await cdp.send('HeapProfiler.collectGarbage')
  const reloads: string[] = []
  p.on('request', (request) => {
    if (new URL(request.url()).pathname === faceUrl('candle')) reloads.push(request.url())
  })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await center(stock)] })
  await expect(stock).not.toHaveAttribute('data-lit', 'true')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  for (let i = 0; i < 3; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: point.x + 10, y: point.y - 3 }],
    })
    await expect(p.locator('.inspection, .previewing, .tile.aim')).toHaveCount(0)
    await expect(selected).toHaveCount(i)
    if (i > 0) {
      await expect(p.locator('.selection')).toHaveCSS('opacity', '1')
      await expect(selected.first()).toBeEnabled()
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(selected).toHaveCount(i + 1)
  }
  await expect(action(p, '点名')).toBeEnabled()
  await expect(card.locator('.stack-count')).toHaveText('3/3')
  expect(reloads).toHaveLength(0)
  await cdp.detach()
})

test('gliding across a seam holds the last card through small reversals, a hold never plays', async ({
  table,
}) => {
  const { first } = await table.deal(deck(2, { skip: 2 }))
  const p = first.page
  const cdp = await p.context().newCDPSession(p)
  const a = await center(tile(p, 'defuse'))
  const b = await center(tile(p, 'skip'))
  const edge = (a.x + b.x) / 2
  const start = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] })
  const move = (x: number) =>
    cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: a.y }] })
  const end = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await start()
  await expect(p.locator('.inspection .detail')).toContainText('只有你知道放在哪儿')
  const before = await center(p.locator('.inspection-card'))
  await move(b.x)
  await expect(tile(p, 'skip')).toHaveClass(/aim/)
  expect(await center(p.locator('.inspection-card'))).toEqual(before)
  await end()
  await expect(p.locator('.selection, .inspection')).toHaveCount(0)
  await start()
  await move(edge - 6)
  await expect(tile(p, 'defuse')).toHaveClass(/aim/)
  const preview = await p.locator('.inspection-card').elementHandle()
  await move(edge + 2)
  await expect(tile(p, 'defuse')).toHaveClass(/aim/)
  await move(edge + 9)
  await expect(tile(p, 'skip')).toHaveClass(/aim/)
  await move(edge - 2)
  await expect(tile(p, 'skip')).toHaveClass(/aim/)
  expect(await preview!.evaluate((el) => el.isConnected)).toBe(true)
  await end()
  await expect(action(p, '出牌')).toBeEnabled()
  await expect(p.locator('.selection button')).toHaveCount(1)
  await cdp.detach()
})

test('a few pixels of edge jitter preserve the preview but never commit an outside release', async ({
  table,
}) => {
  const { first } = await table.deal(deck(2, { skip: 2 }))
  const p = first.page
  const cdp = await p.context().newCDPSession(p)
  const card = tile(p, 'skip')
  const point = await center(card)
  const edge = point.x + (await card.evaluate((el) => el.clientWidth * 0.58))
  const move = (x: number) =>
    cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: point.y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  await move(edge - 4)
  const preview = await p.locator('.inspection-card').elementHandle()
  for (const offset of [3, -2, 4, -1, 3]) await move(edge + offset)
  await expect(tile(p, 'skip')).toHaveClass(/aim/)
  expect(await preview.evaluate((el) => el.isConnected)).toBe(true)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(action(p, '摸牌')).toBeEnabled()
  await expect(p.locator('.inspection, .selection')).toHaveCount(0)
  await cdp.detach()
})

test('touch glide, second finger and touch cancellation use the primary endpoint', async ({
  table,
}) => {
  const { first } = await table.position(fullTable())
  const a = first.page,
    cdp = await a.context().newCDPSession(a)
  const firstTouch = { ...(await center(tile(a, 'vision'))), id: 1 }
  const lastTouch = { ...(await center(tile(a, 'mirror'))), id: 1 }
  const other = { ...(await center(tile(a, 'skip'))), id: 2 }
  const send = (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    touchPoints: (typeof firstTouch)[],
  ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  await send('touchStart', [firstTouch])
  await send('touchMove', [lastTouch])
  await expect(tile(a, 'mirror')).toHaveClass(/aim/)
  await send('touchCancel', [])
  await expect(a.locator('.selection')).toHaveCount(0)
  await send('touchStart', [firstTouch])
  await send('touchStart', [firstTouch, other])
  await send('touchMove', [lastTouch, other])
  await send('touchEnd', [])
  await expect(a.locator('.selection button')).toHaveAccessibleName('退回镜猫')
  await expect(a.locator('.inspection')).toHaveCount(0)
  await cdp.detach()
})

test('dragging a bomb opens a private gap under the finger until confirmed', async ({ table }) => {
  const { first, second } = await table.position(openingBomb(8))
  const a = first.page
  await action(a, '摸牌').tap()
  await action(a, '拆解').tap()
  const slider = a.getByLabel('放回深度')
  await expect(slider).toBeEnabled()
  const box = (await slider.boundingBox())!
  const slot = a.locator('.bomb-slot img')
  const start = await center(slot)
  const middle = await center(slider)
  const cdp = await a.context().newCDPSession(a)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [middle] })
  await expect(slider).toHaveValue('4')
  await expect(a.locator('.cut-stack .below')).toHaveCount(4)
  expect(Math.abs((await center(slot)).y - middle.y)).toBeLessThan(2)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: box.x - 5, y: box.y + box.height + 15 }],
  })
  await expect(a.locator('.placement output')).toHaveText('最后一张是炸弹（第 9 张）')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(slider).toHaveValue('8')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [middle] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [start] })
  await expect(slider).toHaveValue('0')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await cdp.detach()
  await expect(slider).toHaveValue('8')
  await phase(second.page, 'place')
  await expect(second.page.locator('.placement')).toHaveCount(0)
  await tap(a, '放回')
  await phase(second.page, 'turn')
  expect(second.cue).toEqual({ kind: 'placed', by: first.room!.me })
})

test('the printed bomb follows the finger between slots and snaps on release', async ({ table }) => {
  const { first, second } = await table.position(openingBomb(5))
  const p = first.page
  await action(p, '摸牌').tap()
  await action(p, '拆解').tap()
  const input = p.getByLabel('放回深度')
  await expect(input).toBeEnabled()
  const face = p.locator('.bomb-slot img')
  const marker = p.locator('.depth-marker')
  const top = await center(input)
  const travel = (await p.locator('.cut-stack').boundingBox())!.height
  top.y -= travel / 2
  const cdp = await p.context().newCDPSession(p)
  const x = top.x - 50
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: top.y }] })
  await expect(marker).toHaveCSS('opacity', '1')
  expect((await center(marker)).x).toBeGreaterThan(top.x)
  for (const fraction of [0.67, 0.13, 0.79, 0.46]) {
    const y = top.y + travel * fraction
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
    await expect(input).toHaveValue(String(Math.round(fraction * 5)))
    const print = await center(face)
    expect(Math.abs(print.x - top.x)).toBeLessThan(1)
    expect(Math.abs(print.y - y)).toBeLessThan(1)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
  await expect(marker).toHaveCSS('opacity', '0')
  await expect(input).toHaveValue('2')
  await expect(p.locator('.placement output')).toHaveText('从上往下，第 3 张是炸弹')
  await expect
    .poll(async () => Math.abs((await center(face)).y - (top.y + travel * 0.4)))
    .toBeLessThan(1)
  await phase(second.page, 'place')
  await tap(p, '放回')
  await phase(second.page, 'turn')
})

test('a dense stack holds its depth when the bomb is picked up by its edge', async ({ table }) => {
  const { first } = await table.position(openingBomb(69))
  const page = first.page
  await page.setViewportSize({ width: 402, height: 709 })
  await action(page, '摸牌').tap()
  await action(page, '拆解').tap()
  const slider = page.getByLabel('放回深度')
  await expect(slider).toBeEnabled()
  const top = await center(page.locator('.bomb-slot img'))
  const travel = (await page.locator('.cut-stack').boundingBox())!.height
  const x = top.x,
    y = top.y + (35 / 69) * travel
  await page.touchscreen.tap(x, y)
  await expect(slider).toHaveValue('35')
  await page.touchscreen.tap(x, y + 15)
  await expect(slider).toHaveValue('35')
  const face = (await page.locator('.bomb-slot img').boundingBox())!
  await page.touchscreen.tap(face.x + face.width * 0.16, face.y + face.height - 4)
  await expect(slider).toHaveValue('35')

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: y - 16 }],
  })
  await expect(slider).toHaveValue('35')
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x, y: y - 18 }],
  })
  await expect(slider).toHaveValue('35')
  // Reverse a short movement back into the initial grip.
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x, y: y - 26 }],
  })
  await expect(slider).not.toHaveValue('35')
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x, y: y - 16 }],
  })
  await expect(slider).toHaveValue('35')
  // Halfway is the lower gap, even when the print's transformed centre
  // is a fraction of a pixel above or below the pointer coordinate.
  for (const depth of [63, 34.49, 34.5, 34.51, 12, 43.5, 55]) {
    const target = top.y + (depth / 69) * travel
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: target }],
    })
    const index = Math.round(depth)
    await expect(slider).toHaveValue(String(index))
    await expect(page.locator('.cut-stack i:not(.below)')).toHaveCount(index)
    expect(Math.abs((await center(page.locator('.bomb-slot img'))).y - target)).toBeLessThan(1)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
  await expect(slider).toHaveValue('55')
})

test('swiping a waiting hand cannot preview cards while the opponent disarms and places', async ({
  table,
}) => {
  const { first, second } = await table.deal(deck(2, { skip: 2, bomb: 4 }))
  const a = first.page
  const b = second.page
  const cdp = await b.context().newCDPSession(b)
  const swipe = async () => {
    const point = await center(tile(b, 'skip'))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: point.x, y: point.y - 34 }],
    })
    await b.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    )
    await expect(
      b.locator('.inspection, .previewing, .tile.aim, .tile.chosen, .selection'),
    ).toHaveCount(0)
  }
  await tap(a, '摸牌')
  await phase(b, 'danger')
  await expect(action(a, '拆解')).toBeEnabled()
  await swipe()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await action(a, '拆解').tap()
  await phase(b, 'place')
  await expect(a.getByLabel('放回深度')).toBeEnabled()
  await swipe()
  await tap(a, '放回')
  await expect(action(b, '摸牌')).toBeEnabled()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
  await expect(b.locator('.selection')).toHaveCount(0)
  await tile(b, 'skip').tap()
  await expect(action(b, '出牌')).toBeEnabled()
})
