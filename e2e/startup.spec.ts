import { button, expect, test, tap, tile } from './table'
import { sameHands } from './positions'

test('a slow hand illustration holds the first frame until the whole table is ready', async ({
  page,
}) => {
  let release!: () => void
  const hold = new Promise<void>((resolve) => (release = resolve))
  const pending = page.waitForRequest('**/hand/claw.webp')
  await page.route('**/hand/claw.webp', async (route) => {
    await hold
    await route.continue()
  })
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await pending
    await expect(page.locator('#boot')).toBeVisible()
    await expect(page.locator('.home, .topbar, dialog, .fallback')).toHaveCount(0)
  } finally {
    release()
  }
  await expect(button(page, '创建房间')).toBeVisible()
  await expect(page.locator('#boot, .fallback')).toHaveCount(0)
  await expect(page.locator('.scene canvas')).toBeVisible()
  const ready = await page.evaluate(() => ({
    images: Array.from(document.images).every((img) => img.complete && img.naturalWidth > 0),
    text: document.fonts.check('450 16px "Night Serif"'),
    codes: document.fonts.check('18px "Night Codes"'),
  }))
  expect(ready).toEqual({ images: true, text: true, codes: true })
  const late: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'http:' && /\.(svg|webp|woff2)$/.test(url.pathname)) late.push(url.pathname)
  })
  await tap(page, '加入房间')
  await expect(page.getByLabel('房间码', { exact: true })).toBeFocused()
  await expect(page.locator('.paper-skin')).toBeVisible()
  await tap(page, '关闭')
  await tap(page, '单人练习')
  await expect(page.locator('.rack.hand .front').first()).toBeVisible()
  expect(late).toEqual([])
})

test('the 3D table can open an invitation without waiting for fallback artwork', async ({ page }) => {
  const stills: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/stills/')) stills.push(request.url())
  })
  await page.goto('/?room=K9X67H')
  await expect(page.locator('#boot')).toHaveCount(0)
  await expect(page.locator('.scene canvas')).toBeVisible()
  expect(stills).toEqual([])
  await expect(page.getByLabel('房间码', { exact: true })).toHaveValue('K9X67H')
  await tap(page, '关闭')
  await expect(button(page, '创建房间')).toBeVisible()
})

test('static mode uses the alternate orientation only if a background is missing', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined })
  })
  const stills: string[] = []
  await page.route('**/stills/*', (route) => {
    const path = new URL(route.request().url()).pathname
    stills.push(path)
    return path === '/stills/home.webp' ? route.abort() : route.continue()
  })
  await page.goto('/')
  await expect(button(page, '单人练习')).toBeVisible()
  expect(stills.sort()).toEqual(['/stills/home-wide.webp', '/stills/home.webp', '/stills/table.webp'])
  const background = page.locator('.fallback img')
  expect(await background.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  stills.length = 0
  await tap(page, '单人练习')
  await expect(page.locator('.game')).toBeVisible()
  await expect
    .poll(() => background.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)
  expect(stills).toEqual([])
  await page.setViewportSize({ width: 844, height: 390 })
  await expect
    .poll(() => background.evaluate((img: HTMLImageElement) => img.currentSrc))
    .toContain('/stills/table-wide.webp')
})

test('a failed WebGL context prepares both static screens before play', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...options: unknown[]
    ) {
      return type === 'webgl2' ? null : Reflect.apply(getContext, this, [type, ...options])
    } as typeof getContext
  })
  const stills: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/stills/')) stills.push(path)
  })
  await page.goto('/')
  await expect(button(page, '单人练习')).toBeVisible()
  expect(stills.sort()).toEqual(['/stills/home.webp', '/stills/table.webp'])
  stills.length = 0
  await tap(page, '单人练习')
  await expect(page.locator('.game')).toBeVisible()
  await expect(page.locator('.fallback img')).toBeVisible()
  expect(stills).toEqual([])
})

test('a missing hand or table print reuses its decoded partner without fetching on tap', async ({
  table,
}) => {
  const requests: string[] = []
  for (const { page } of [table.host, table.guest]) {
    await page.route(/\/(hand\/claw|cards\/oracle)\.webp$/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
  }
  const { first } = await table.position(sameHands(['attack', 'vision']))
  const p = first.page
  expect(requests).toHaveLength(4)
  const hand = tile(p, 'attack').locator('.front')
  const selection = p.locator('.selection img')
  for (const card of ['attack', 'vision'] as const) {
    await tile(p, card).tap()
    await expect(selection).toBeVisible()
    for (const print of [hand, selection]) {
      expect(
        await print.evaluate(
          (img: HTMLImageElement) =>
            img.complete && img.naturalWidth > 0 && img.currentSrc.startsWith('blob:'),
        ),
      ).toBe(true)
    }
    await tile(p, card).tap()
    await expect(selection).toHaveCount(0)
  }
  expect(requests).toHaveLength(4)
})

test('a warm mobile visit reuses the decoded prints through play and refresh', async ({ page }) => {
  // Request interception disables the HTTP cache. Keep it on here so
  // WebKit can exercise the revalidation path after a normal refresh.
  const ready = button(page, '创建房间')
  await page.goto('/')
  await expect(ready).toBeVisible()
  await page.reload()
  await expect(ready).toBeVisible()
  await page.goto('/?v=warm')
  await expect(ready).toBeVisible()
  const requests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'http:' && /\.(svg|webp|woff2)$/.test(url.pathname))
      requests.push(url.pathname)
  })
  await tap(page, '单人练习')
  const face = page.locator('.rack.hand img.front').first()
  await expect(face).toBeVisible()
  expect(await face.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(
    true,
  )
  expect(requests).toEqual([])
  const url = page.url()
  await page.reload()
  await expect(face).toBeVisible()
  await expect(page).toHaveURL(url)
})
