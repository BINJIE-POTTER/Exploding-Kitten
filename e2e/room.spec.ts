import { test, expect, button, action, deck, tap, phase } from './table'

test('create, invite by QR or link, refuse a third seat, hand over an empty table', async ({
  table,
  context,
}) => {
  const { host, guest } = table
  const a = host.page,
    b = guest.page
  const address = await host.open()
  const code = new URL(address).searchParams.get('room')
  expect(code).toMatch(/^[A-Z2-9]{6}$/)
  await tap(a, '邀请朋友')
  const qr = a.getByAltText('入座二维码')
  await expect(qr).toHaveAttribute('src', /^data:image\/png;base64,/)
  await expect(a.getByLabel('邀请链接')).toHaveValue(address)
  await expect(a.locator('.code-line b')).toHaveText(code!)
  await guest.join(address)
  await expect(a.getByRole('dialog')).toHaveCount(0)
  await expect(a.locator('.seats')).toContainText('银爪')
  const third = await context.newPage()
  await third.goto('/')
  await tap(third, '加入房间')
  await third.locator('.code-field').fill(address)
  await expect(third.locator('.code-field')).toHaveValue(code!)
  await tap(third, '入座')
  await expect(third.getByRole('alert')).toHaveText('两只猫都已入座')
  await third.close()
  await tap(a, '离开房间')
  await expect(button(a, '创建房间')).toBeVisible()
  await expect(button(b, '房间设置')).toBeVisible()
  await expect(button(b, '邀请朋友')).toBeVisible()
})

test('edit counts, reject invalid deals and synchronize settings with a ready guest', async ({
  table,
}) => {
  const { host, guest } = table
  const a = host.page,
    b = guest.page
  await guest.join(await host.open())
  await tap(b, '准备')
  await tap(b, '本局牌组')
  await tap(a, '房间设置')
  const totals = (p: typeof a) => p.locator('.totals strong')
  await expect(totals(a)).toHaveText(['59', '10', '49'])
  await a.getByLabel('炸弹张数').fill('0')
  await expect(button(a, '保存设置')).toBeDisabled()
  await tap(a, '恢复默认')
  await a.getByLabel('每人起手张数').fill('60')
  await expect(a.locator('.settings-foot .error')).toContainText('还差')
  await tap(a, '恢复默认')
  await tap(a, '增加每人起手')
  await a.getByRole('button', { name: /功能牌.*6 种/ }).tap()
  await a.getByLabel('洗牌张数').fill('3')
  await expect(totals(a)).toHaveText(['57', '12', '45'])
  await tap(a, '保存设置')
  await expect(totals(b)).toHaveText(['57', '12', '45'])
  await expect(b.locator('dialog input')).toHaveCount(0)
  await tap(b, '关闭')
  await expect(button(b, '准备')).toBeEnabled()
  await table.ready()
  for (const player of [host, guest]) {
    expect(player.game.hand).toHaveLength(6)
    expect(player.game.hand.filter((id) => id === 'defuse')).toHaveLength(1)
    expect(player.game.stockSize).toBe(45)
    expect(player.game.rivalSize).toBe(6)
    expect(player.game).not.toHaveProperty('hands')
    expect(player.game).not.toHaveProperty('stock')
  }
})

test('default game survives a page navigation, pause, resume, surrender and rematch', async ({
  table,
}) => {
  const { first, second } = await table.deal()
  const a = first.page,
    b = second.page
  expect(first.game.hand).toHaveLength(5)
  expect(first.game.stockSize).toBe(49)
  const cards = second.game.hand
  const url = b.url()
  await b.goto('about:blank')
  await expect(a.locator('.pause h2')).toHaveText('等待对方回来')
  await expect(action(a, '摸牌')).toBeDisabled()
  await b.goto(url)
  await phase(b, 'turn')
  await expect(a.locator('.pause')).toHaveCount(0)
  expect(second.game.hand).toEqual(cards)
  await tap(b, '牌局菜单')
  await tap(b, '认输')
  await tap(b, '继续游戏')
  await phase(b, 'turn')
  await tap(b, '牌局菜单')
  await tap(b, '认输')
  await tap(b, '确认认输')
  await expect(a.locator('.result h1')).toHaveText('胜局')
  await expect(b.locator('.result h1')).toHaveText('败局')
  expect((await table.ready(true)).first === second).toBe(true)
  expect(first.room?.round).toBe(2)
})

test('practice with motion reduced works even when WebGL is unavailable', async ({ table }) => {
  const p = table.host.page
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.addInitScript((cfg) => {
    Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined })
    localStorage.setItem('night.v1.config', JSON.stringify(cfg))
  }, deck(1))
  await p.goto('/')
  await tap(p, '玩法')
  await tap(p, '图鉴')
  await expect(p.locator('.guide-cards article')).toHaveCount(8)
  await tap(p, '组合')
  await expect(p.locator('.guide-combos article')).toHaveCount(3)
  await tap(p, '关闭')
  await tap(p, '单人练习')
  await expect(p.locator('.fallback')).toBeVisible()
  await expect(action(p, '摸牌')).toBeEnabled()
  await expect(p.locator('.stock .stock-fallback')).toBeVisible()
  const playerStarted = table.host.game.pile.length === 0
  await action(p, '摸牌').tap()
  await action(p, '拆解').tap()
  await tap(p, '放回')
  if (playerStarted) await action(p, '摸牌').tap()
  await expect(p.locator('.result h1')).toHaveText(playerStarted ? '败局' : '胜局')
})
