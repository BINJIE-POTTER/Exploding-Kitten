import { button, center, expect, tap, test } from './table'

test('a portrait keyboard shrinking the viewport keeps the entry sheet centred', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 932 })
  await page.goto('/')
  await tap(page, '加入房间')
  const dialog = page.getByRole('dialog')
  const code = dialog.getByLabel('房间码', { exact: true })
  await expect(code).toBeFocused()
  const start = (await dialog.boundingBox())!
  // A content-resizing keyboard can make the viewport wider than it is tall.
  await page.setViewportSize({ width: 430, height: 348 })
  await code.fill('VJH723')
  await expect(code).toHaveValue('VJH723')
  const shrunk = (await dialog.boundingBox())!
  expect(shrunk.x).toBeCloseTo(start.x, 0)
  expect(shrunk.width).toBeCloseTo(start.width, 0)
  await expect(code).toBeInViewport()
  await page.setViewportSize({ width: 430, height: 932 })
  await expect(code).toHaveValue('VJH723')
  await expect(button(page, '入座')).toBeEnabled()
})

test('a short screen can correct a failed room code and join with a full invite link', async ({
  table,
}) => {
  const { host, guest } = table
  // Use a real closed room so a failed join never depends on a guessed code.
  const expired = new URL(await host.open()).searchParams.get('room')!
  await tap(host.page, '离开房间')
  await expect(button(host.page, '创建房间')).toBeVisible()

  const p = guest.page
  await p.setViewportSize({ width: 320, height: 568 })
  await p.goto('/')
  await tap(p, '加入房间')
  const dialog = p.getByRole('dialog')
  const code = dialog.getByLabel('房间码', { exact: true })
  const nick = dialog.getByLabel('昵称', { exact: true })
  const enter = button(p, '入座')
  await expect(code).toBeFocused()
  await expect(p.locator('.home-main')).toHaveCSS('opacity', '0')
  await expect(enter).toBeDisabled()
  await code.fill('ab- 01IOc')
  await expect(code).toHaveValue('ABC')
  await expect(enter).toBeDisabled()
  await code.fill(expired.toLowerCase())
  await expect(code).toHaveValue(expired)
  await expect(enter).toBeEnabled()
  expect(await code.evaluate((el) => el.scrollLeft)).toBe(0)
  await nick.fill('  ')
  await expect(enter).toBeDisabled()
  await nick.fill('灯芯')
  const initial = await center(enter)
  await nick.press('Enter')
  const error = dialog.getByRole('alert')
  await expect(error).toBeVisible()
  await expect(error).not.toBeEmpty()
  expect(Math.abs((await center(enter)).y - initial.y)).toBeLessThan(1)
  await code.fill('A')
  await expect(error).toHaveCount(0)

  const invite = await host.open()
  await p.setViewportSize({ width: 568, height: 320 })
  await code.tap()
  await code.selectText()
  // Insert the entire invitation in one input event without using the system clipboard.
  await p.keyboard.insertText(invite)
  await expect(code).toHaveValue(new URL(invite).searchParams.get('room')!)
  await expect(nick).toHaveValue('灯芯')
  await enter.tap()
  await expect(dialog).toHaveCount(0)
  await expect(button(p, '准备')).toBeVisible()
  await expect(host.page.getByText('灯芯', { exact: true })).toBeVisible()
})

test('partial invite, mid-code correction and pasting over an existing code', async ({ page }) => {
  await page.goto('/?room=01.a-b%EF%BC%93d')
  const code = page.getByLabel('房间码', { exact: true })
  await expect(code).toBeFocused()
  await expect(code).toHaveValue('AB3D')
  await code.evaluate((el: HTMLInputElement) => el.setSelectionRange(1, 2))
  await page.keyboard.type('mk')
  await expect(code).toHaveValue('AMK3D')
  await code.press('ArrowRight')
  await code.press('ArrowRight')
  await code.press('j')
  await expect(code).toHaveValue('AMK3DJ')
  // Dispatch a clipboard event locally without reading or changing the user's clipboard.
  for (const value of ['n7s28w', 'https://example.org/?room=VJ799X&other=abc']) {
    await code.evaluate((el, text) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: clipboardData })
      el.dispatchEvent(event)
    }, value)
    await expect(code).toHaveValue(value.includes('?') ? 'VJ799X' : 'N7S28W')
  }
  await tap(page, '关闭')
  await expect(page.locator('.home-main')).toHaveCSS('opacity', '1')
})

test('an unavailable clipboard exposes the selected room code or full invite on demand', async ({
  table,
}) => {
  const { host } = table
  const p = host.page
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
    document.execCommand = () => false
  })
  const address = await host.open()
  await tap(p, '邀请朋友')
  const link = p.getByLabel('邀请链接', { exact: true })
  await expect(link).toBeHidden()
  await tap(p, '复制房间码')
  const code = p.getByLabel('房间码', { exact: true })
  await expect(code).toBeVisible()
  await expect(code).toHaveValue(new URL(address).searchParams.get('room')!)
  await expect(link).toBeHidden()
  await tap(p, '复制链接')
  await expect(link).toBeVisible()
  await expect(link).toHaveValue(address)
})

test('the invite code and link still work if the QR encoder cannot load', async ({ table }) => {
  const { host } = table
  const p = host.page
  const address = await host.open()
  let release!: () => void
  const pending = new Promise<void>((resolve) => (release = resolve))
  await p.route('**/assets/*.js', async (route) => {
    await pending
    await route.abort()
  })
  try {
    await tap(p, '邀请朋友')
    await expect(p.locator('.copy-status')).toHaveText('正在生成二维码…')
    await expect(p.locator('.invite-mark')).toBeVisible()
    await expect(button(p, '复制链接')).toBeEnabled()
  } finally {
    release()
  }
  await expect(p.locator('.copy-status')).toHaveText('把房间码或链接发给朋友即可')
  await expect(p.locator('.invite-mark')).toBeVisible()
  await expect(p.locator('.code-line b')).toHaveText(new URL(address).searchParams.get('room')!)
  await expect(p.getByLabel('邀请链接')).toHaveValue(address)
})

test('closing a nickname edit discards changes, while Enter saves a trimmed name across reloads', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await page.goto('/')
  const profile = page.getByRole('button', { name: /^更改昵称/ })
  const dialog = page.getByRole('dialog')
  const nick = dialog.getByLabel('昵称', { exact: true })
  await profile.tap()
  const original = await nick.inputValue()
  await nick.fill('临时名')
  await tap(page, '关闭')
  await expect(dialog).toHaveCount(0)
  await profile.tap()
  await expect(nick).toHaveValue(original)
  await nick.fill('仍未保存')
  await nick.press('Escape')
  await expect(dialog).toHaveCount(0)
  await profile.tap()
  await expect(nick).toHaveValue(original)
  await nick.fill('  ')
  await expect(button(page, '保存')).toBeDisabled()
  await nick.fill('  灰绒  ')
  await nick.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(profile).toContainText('灰绒')
  await page.reload()
  await profile.tap()
  await expect(nick).toHaveValue('灰绒')
})

test('sheets keep a continuous shadow and can close mid-unfold without trapping focus', async ({
  page,
}) => {
  await page.goto('/')
  const trigger = button(page, '房间设置')
  await trigger.focus()
  await page.keyboard.press('Enter')
  const dialog = page.locator('dialog[open]')
  const skin = dialog.locator('.paper-skin')
  await expect(skin).toBeVisible()
  await expect(skin).toHaveCSS('clip-path', 'none')
  await expect(skin).toHaveCSS('filter', /drop-shadow/)
  await expect(dialog.locator('.paper')).toHaveCSS('filter', 'none')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await tap(page, '加入房间')
  await expect(page.getByLabel('房间码', { exact: true })).toBeFocused()
  await page.mouse.click(3, 22)
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.home-main')).toHaveCSS('opacity', '1')
})

test('switching game sheets holds the scrim and a quick dismiss does not close the next sheet', async ({
  table,
}) => {
  const { first } = await table.deal()
  const p = first.page
  const dialog = p.locator('dialog[open]')
  await tap(p, '牌局菜单')
  const scrim = () => p.locator('.app').evaluate((app) => getComputedStyle(app, '::after').opacity)
  await expect.poll(scrim).toBe('1')
  await dialog.getByRole('button', { name: '玩法' }).tap()
  await expect(dialog).toHaveCount(1)
  await expect(dialog).toHaveAttribute('data-replacing', 'true')
  expect(await scrim()).toBe('1')
  await tap(p, '关闭')
  await expect(dialog).toHaveCount(0)
  await tap(p, '牌局菜单')
  await tap(p, '认输')
  await expect(dialog).toHaveAccessibleName('确定认输？')
  await tap(p, '继续游戏')
  await expect(dialog).toHaveCount(0)
  await expect(button(p, '从牌堆摸牌')).toBeEnabled()
})

test('immediately reopening the same sheet restores focus and cancels its exit', async ({ page }) => {
  await page.goto('/')
  const trigger = button(page, '房间设置')
  const pt = await center(trigger)
  await trigger.tap()
  const dialog = page.locator('dialog[open]')
  await expect(dialog).toBeVisible()
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Escape')
    await page.touchscreen.tap(pt.x, pt.y)
    await expect(dialog).toBeVisible()
    await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  }
  await expect(dialog).toHaveCSS('opacity', '1')
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).toHaveCount(0)
})
