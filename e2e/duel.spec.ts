import { test, expect, tap, phase, deck, tile, action, center } from './table'
import { CATS, NORMAL } from '../shared/cards'
import { fullTable, sameHands } from './positions'
import { faceUrl } from '../client/assets'

test('live table, mandatory disarm, last-card insertion, explosion and winner', async ({ table }) => {
  const { first, second } = await table.deal(deck(1))
  for (const { page } of [first, second]) {
    await expect(page.locator('.scene canvas')).toBeVisible()
    await expect(page.locator('.fallback')).toHaveCount(0)
    await expect(page.locator('.rack .tile')).toHaveCount(1)
  }
  for (const { page } of [first, second]) {
    await tap(page, '从牌堆摸牌')
    await phase(page, 'danger')
    await expect(page.locator('.fx-danger .draw-flight img').first()).toHaveAttribute(
      'src',
      faceUrl('bomb'),
    )
    await expect(page.locator('.threat')).toBeVisible()
    await expect
      .poll(async () => {
        const bomb = await center(page.locator('.threat'))
        return Math.abs(bomb.x - page.viewportSize()!.width / 2)
      })
      .toBeLessThan(2)
    await expect(action(page, '摸牌')).toHaveCount(0)
    await action(page, '拆解').tap()
    await phase(page, 'place')
    await expect(page.locator('.cut svg')).toHaveCount(1)
    await expect(page.locator('.only-slot img')).toHaveAttribute('src', faceUrl('bomb'))
    await expect(page.getByLabel('放回深度')).toHaveCount(0)
    await expect(page.locator('.placement output')).toHaveText('下一张就是炸弹')
    await tap(page, '放回')
    await phase(page, 'turn')
  }
  await expect(first.page.locator('.rack .tile')).toHaveCount(0)
  expect(first.game.pile).toEqual(['defuse', 'defuse'])
  await action(first.page, '摸牌').tap()
  await expect(first.page.locator('.blast')).toBeVisible()
  await expect(second.page.locator('.blast')).toBeVisible()
  await expect(first.page.locator('.fx-explosion .draw-flight')).toHaveCount(1)
  await expect(first.page.locator('.result h1')).toHaveText('败局')
  await expect(second.page.locator('.result h1')).toHaveText('胜局')
  expect(first.game.phase).toEqual({ kind: 'over', winner: second.room?.me, reason: 'explosion' })
})

test('private vision survives reconnect, preserves order and redacts the subsequent draw', async ({
  table,
}) => {
  const { first, second } = await table.deal(deck(2, { vision: 4 }))
  const a = first.page,
    b = second.page
  await first.play('vision')
  await phase(a, 'vision')
  await phase(b, 'vision')
  expect([first.replies, second.replies]).toEqual([0, 0])
  await expect(action(b, '继续')).toHaveCount(0)
  await expect(a.locator('.vision.local .foresight')).toHaveCount(3)
  await expect(b.locator('.vision.away img')).toHaveCount(3)
  await expect(b.locator('.vision.away img:not(.reverse)')).toHaveCount(0)
  const top = first.game.vision!
  expect([...top].sort()).toEqual(['bomb', 'vision', 'vision'])
  expect(second.game).not.toHaveProperty('vision')
  await expect(action(a, '收好')).toBeEnabled()
  const faces = a.locator('.vision.local img:not(.reverse)')
  const [right, middle, left] = await Promise.all(
    top.map(async (id, depth) => {
      const face = faces.nth(depth)
      await expect(face).toHaveAttribute('src', faceUrl(id))
      return (await center(face)).x
    }),
  )
  expect(right).toBeGreaterThan(middle)
  expect(middle).toBeGreaterThan(left)
  expect((await center(a.getByText('顶', { exact: true }))).x).toBeGreaterThan(right)
  expect((await center(a.getByText('底', { exact: true }))).x).toBeLessThan(left)
  await expect(b.locator('.top-of-deck')).toHaveCount(0)
  await a.reload()
  await phase(a, 'vision')
  expect(first.game.vision).toEqual(top)
  await action(a, '收好').tap()
  await action(a, '摸牌').tap()
  if (top[0] === 'bomb') {
    await phase(a, 'danger')
    await action(a, '拆解').tap()
    await tap(a, '底部')
    await expect(a.locator('.placement output')).toHaveText('最后一张是炸弹（第 3 张）')
    await expect(b.getByLabel('放回深度')).toHaveCount(0)
    await tap(a, '放回')
    await action(b, '摸牌').tap()
    await expect.poll(() => second.cue?.kind).toBe('draw')
    expect(second.cue).toMatchObject({ card: 'vision' })
    await expect.poll(() => first.cue?.kind).toBe('draw')
    expect(first.cue).not.toHaveProperty('card')
  } else {
    await expect.poll(() => first.cue?.kind).toBe('draw')
    expect(first.cue).toMatchObject({ card: top[0] })
    await expect.poll(() => second.cue?.kind).toBe('draw')
    expect(second.cue).not.toHaveProperty('card')
  }
  const [owner, rival] = top[0] === 'bomb' ? [b, a] : [a, b]
  await expect(tile(owner, 'vision').locator('.received')).toHaveCount(1)
  await expect(owner.locator('.received')).toHaveCount(1)
  await expect(owner.locator('.received')).toHaveCSS('animation-name', 'none')
  await expect(owner.locator('.received')).toHaveCSS('transform', 'none')
  await expect(rival.locator('.received')).toHaveCount(0)
  const flight = '.fx-draw .draw-flight'
  await expect(owner.locator(flight + ' img')).toHaveCount(2)
  await expect(owner.locator(flight + ' img').first()).toHaveAttribute('src', faceUrl('vision', true))
  await expect(rival.locator(flight + ' img')).toHaveCount(1)
  await expect(rival.locator(flight + ' img')).toHaveAttribute('src', faceUrl('back'))
  await Promise.all(
    [owner, rival].map(async (page) => {
      const card = page.locator(flight)
      const path = await card.evaluate((el) =>
        (el.getAnimations()[0].effect as KeyframeEffect).getKeyframes().map((frame) => frame.transform),
      )
      expect(path[0]).not.toEqual(path.at(-1))
      await expect(card).toHaveCount(0)
    }),
  )
  await expect(action(rival, '摸牌')).toBeEnabled()
  await expect(owner.locator('.received')).toBeVisible()
  if (top[0] === 'bomb') await expect(owner.locator('.received .stack-count')).toHaveText('×2')
})

for (const size of [1, 2]) {
  test(
    'vision privately shows a short stock of ' + size + ' without filler cards',
    async ({ table }) => {
      for (const player of [table.host, table.guest]) {
        await player.page.setViewportSize({ width: 568, height: 320 })
        await player.page.emulateMedia({ reducedMotion: 'reduce' })
      }
      const { first, second } = await table.deal(deck(2, { vision: size + 1 }))
      await first.play('vision')
      await Promise.all([phase(first.page, 'vision'), phase(second.page, 'vision')])
      expect(first.game.stockSize).toBe(size)
      const shown = first.page.locator('.foresight')
      await expect(shown).toHaveCount(size)
      await expect(second.page.locator('.vision img')).toHaveCount(size)
      await expect(second.page.locator('.vision img:not(.reverse)')).toHaveCount(0)
      await expect(first.page.locator('.top-of-deck span')).toHaveText(
        size === 1 ? ['顶'] : ['顶', '底'],
      )
      expect(await shown.first().evaluate((el) => el.getAnimations().length)).toBe(0)
      await action(first.page, '收好').tap()
      await phase(first.page, 'turn')
      expect(first.game.stockSize).toBe(size)
    },
  )
}

test('drawing from the stock with reduced motion immediately shows the hand and skips both flights', async ({
  table,
}) => {
  const { first, second } = await table.deal(deck(1, { vision: 4 }))
  for (const { page } of [first, second]) await page.emulateMedia({ reducedMotion: 'reduce' })
  // One bomb is possible. Putting it back last guarantees a safe draw next.
  for (const phone of [first, second]) {
    const p = phone.page
    const stock = phone.game.stockSize
    await tap(p, '从牌堆摸牌')
    await expect.poll(() => phone.game.stockSize).toBe(stock - 1)
    if (phone.cue?.kind === 'danger') {
      await action(p, '拆解').tap()
      await tap(p, '底部')
      await tap(p, '放回')
      await phase(p, 'turn')
      continue
    }
    await expect(tile(p, 'vision').locator('.received')).toBeVisible()
    await expect(p.locator('.received')).toHaveCSS('animation-delay', '0s')
    for (const { page } of [first, second])
      await expect(page.locator('.fx-draw .draw-flight')).toHaveCount(0)
    return
  }
  throw new Error('Expected a safe draw after returning the bomb to the bottom')
})

test('two matching cats, undo, paginated backs and a glide across the last group', async ({
  table,
}) => {
  const others = NORMAL.filter((id) => id !== 'veto' && id !== 'candle')
  const { first, second } = await table.position({
    hands: [
      ['defuse', ...Array<'candle'>(11).fill('candle')],
      ['defuse', ...others, ...others, 'skip', 'attack', 'hook', 'candle'],
    ],
    stock: ['bomb'],
  })
  const a = first.page
  await a.setViewportSize({ width: 320, height: 568 })
  const count = tile(a, 'candle').locator('.stack-count')
  await expect(tile(a, 'candle').locator('.card-light')).toHaveCount(1)
  await expect(tile(a, 'defuse')).toHaveClass(/muted/)
  await expect(tile(a, 'candle').locator('.card-light')).toHaveCSS('opacity', '1')
  await expect(tile(second.page, 'candle').locator('.card-light')).toHaveCSS('opacity', '0')
  await expect(count).toHaveText('×11')
  await tile(a, 'candle').tap()
  await expect(count).toHaveText('1/11')
  await expect(action(a, '清空选择')).toHaveCount(0)
  await expect(a.locator('.combo-hint')).toContainText('抽取')
  await expect(action(a, '继续选牌')).toBeDisabled()
  await tile(a, 'candle').tap()
  await expect(count).toHaveText('2/11')
  await expect(action(a, '抽取')).toBeEnabled()
  await tap(a, '清空选择')
  await expect(count).toHaveText('×11')
  await expect(action(a, '摸牌')).toBeEnabled()
  await tile(a, 'candle').tap()
  await tile(a, 'candle').tap()
  await tile(a, 'candle').tap()
  await expect(count).toHaveText('3/11')
  await expect(action(a, '点名')).toBeEnabled()
  await tap(a, '撤回上一张')
  await expect(count).toHaveText('2/11')
  await expect(a.locator('.selection button')).toHaveCount(2)
  await action(a, '抽取').tap()
  await phase(a, 'blind')
  await phase(second.page, 'blind')
  expect([first.replies, second.replies]).toEqual([0, 0])
  const backs = a.locator('.rack.blind .tile')
  await expect(backs).toHaveCount(18)
  await expect(backs.locator('.stack-count')).toHaveCount(0)
  await expect(a.locator('.rack.blind img:not([src="/cards/back.webp"])')).toHaveCount(0)
  await tap(a, '下一组牌背')
  await expect(backs).toHaveCount(5)
  const left = await center(backs.first()),
    right = await center(backs.last())
  await a.mouse.move(left.x, left.y)
  await a.mouse.down()
  await a.mouse.move(right.x, right.y, { steps: 10 })
  await expect(backs.last()).toHaveClass(/aim/)
  await expect(a.locator('.inspection')).toHaveCount(1)
  await a.mouse.up()
  await expect(backs.last()).toHaveAttribute('aria-pressed', 'true')
  await tap(a, '取消选择')
  await expect(action(a, '抽取')).toBeDisabled()
  await backs.last().tap()
  await action(a, '抽取').tap()
  await phase(a, 'turn')
  expect(first.game.hand).toHaveLength(11)
  expect(first.game.rivalSize).toBe(22)
  expect(first.cue).toMatchObject({ kind: 'taken', how: 'blind', miss: false })
  await expect(a.locator('.rack.hand .received')).toHaveCount(1)
  await expect(a.locator('.rack.hand .tile.fx-taken .draw-flight')).toHaveCount(1)
  await expect(second.page.locator('.received')).toHaveCount(0)
})

test('long press, cancel by dragging out, select three actions, name a hit then a miss', async ({
  table,
}) => {
  const { first, second } = await table.deal(deck(7, { shuffle: 12 }))
  const a = first.page,
    card = tile(a, 'shuffle')
  const pt = await center(card)
  await a.mouse.move(pt.x, pt.y)
  await a.mouse.down()
  await expect(a.locator('.inspection .detail')).toHaveText(
    '把摸牌堆里的牌重新洗一遍。手牌和弃牌都不动。',
  )
  await a.mouse.up()
  await expect(a.locator('.selection')).toHaveCount(0)
  await a.mouse.down()
  await a.mouse.move(4, 6, { steps: 6 })
  await a.mouse.up()
  await expect(a.locator('.selection')).toHaveCount(0)
  for (const miss of [false, true]) {
    await card.tap()
    await expect(action(a, '出牌')).toBeEnabled()
    await card.tap()
    await expect(action(a, '继续选牌')).toBeDisabled()
    await card.tap()
    await action(a, '点名').tap()
    await phase(a, 'name')
    await phase(second.page, 'name')
    expect([first.replies, second.replies]).toEqual([0, 0])
    await expect(a.locator('.rack.name .tile')).toHaveCount(2)
    await tile(a, 'defuse', 'name').tap()
    await action(a, '点名').tap()
    await phase(a, 'turn')
    expect(first.cue).toMatchObject({ kind: 'taken', how: 'name', card: 'defuse', miss })
    await expect(tile(a, 'defuse').locator('.received')).toHaveCount(miss ? 0 : 1)
    await expect(a.locator('.draw-flight')).toHaveCount(miss ? 0 : 1)
    await expect(second.page.locator('.taken-away')).toHaveCount(miss ? 0 : 1)
    await expect(a.locator('.draw-flight')).toHaveCount(0)
    await expect(second.page.locator('.taken-away')).toHaveCount(0)
    if (miss) await expect(a.locator('.tip')).toContainText('落空')
  }
  expect(first.game.pile).toHaveLength(6)
  expect(first.game.hand).toEqual(['defuse', 'defuse'])
  expect(first.game.rivalSize).toBe(6)
})

test('five different cats recover a defuse spent by the other player', async ({ table }) => {
  const { first, second } = await table.position(sameHands(CATS))
  const a = first.page,
    b = second.page
  await action(a, '摸牌').tap()
  await action(a, '拆解').tap()
  await tap(a, '放回')
  await phase(b, 'turn')
  await tap(b, '查看共享弃牌堆')
  await expect(b.locator('.discard-grid img')).toHaveCount(1)
  await tap(b, '关闭')
  for (const cat of CATS) await tile(b, cat).tap()
  await expect(b.locator('.selection button')).toHaveCount(5)
  await tap(b, '退回铃猫')
  await expect(action(b, '继续选牌')).toBeDisabled()
  await tile(b, 'bell').tap()
  await action(b, '取回').tap()
  await phase(b, 'recover')
  expect(second.replies).toBe(0)
  await expect(b.locator('.rack.recover .tile')).toHaveCount(6)
  await tile(b, 'defuse', 'recover').tap()
  await action(b, '取回').tap()
  await phase(b, 'turn')
  expect(second.game.hand.filter((c) => c === 'defuse')).toHaveLength(2)
  await expect(tile(b, 'defuse').locator('.received')).toHaveCount(1)
  await expect(b.locator('.draw-flight')).toHaveCount(0)
  expect([...second.game.pile].sort()).toEqual([...CATS].sort())
  await expect.poll(() => first.game.pile).toEqual(second.game.pile)
})

test('only the player with a veto gets buttons and a timer, even after a veto', async ({ table }) => {
  const { first, second } = await table.deal(deck(4, { veto: 6 }))
  await first.play('veto', 3, '点名')
  await phase(second.page, 'reply')
  await expect(action(second.page, '继续')).toBeEnabled()
  await expect(action(second.page, '否决')).toBeEnabled()
  await expect(second.page.getByRole('timer')).toBeVisible()
  await expect(second.page.getByRole('timer')).toHaveText(/[78] 秒/)
  const veto = tile(second.page, 'veto')
  await veto.tap()
  await expect(veto).toHaveAttribute('aria-pressed', 'true')
  await veto.tap()
  await expect(veto).toHaveAttribute('aria-pressed', 'false', { timeout: 1500 })
  await action(second.page, '否决').tap()
  await phase(first.page, 'turn')
  await phase(second.page, 'turn')
  await expect(first.page.getByRole('timer')).toHaveCount(0)
  await expect(action(first.page, '继续')).toHaveCount(0)
  await expect(action(first.page, '摸牌')).toBeEnabled()
  expect(first.cue?.kind).toBe('cancel')
  expect([first.replies, second.replies]).toEqual([1, 1])
  expect(first.game.pile).toEqual(['veto', 'veto', 'veto', 'veto'])
})

test('two rows, shuffle, hook, veto chain, attack stacking, skip and automatic pass', async ({
  table,
}) => {
  const { first, second } = await table.position(fullTable())
  const a = first.page,
    b = second.page
  await expect(a.locator('.rack.hand .tile')).toHaveCount(12)
  await a.setViewportSize({ width: 375, height: 667 })
  await tile(a, 'mirror').tap()
  await tap(a, '撤回上一张')
  await first.play('shuffle')
  await second.pass()
  await expect(a.locator('.shuffle-show img')).toHaveCount(12)
  await first.play('hook')
  await second.pass()
  await phase(a, 'blind')
  await a.locator('.rack.blind .tile').first().tap()
  await action(a, '抽取').tap()
  await phase(a, 'turn')
  await first.play('attack')
  const firstGlow = a.locator('.attack-glow')
  const secondGlow = b.locator('.attack-glow')
  await expect(secondGlow).toBeHidden()
  await expect(b.locator('.response-text')).toHaveCount(0)
  await action(b, '否决').tap()
  await expect(a.locator('.response-text')).toHaveText('攻击 · 已否决')
  await first.pass()
  await phase(a, 'turn')
  expect(first.game.owed).toBe(0)
  await expect(secondGlow).toBeHidden()
  await expect(firstGlow).toBeHidden()
  await first.play('attack')
  await action(b, '否决').tap()
  await action(a, '否决').tap()
  await expect(b.locator('.response-text')).toHaveText('攻击 · 已恢复')
  await expect(secondGlow).toBeHidden()
  await second.pass()
  await expect(b.locator('.debt.mine b')).toHaveText('× 2')
  await expect(secondGlow).toBeVisible()
  await expect(firstGlow).toBeHidden()
  await second.play('attack')
  await expect(secondGlow).toBeVisible()
  await first.pass()
  await expect(a.locator('.debt.mine b')).toHaveText('× 4')
  await expect(firstGlow).toBeVisible()
  await expect(secondGlow).toBeHidden()
  await first.play('skip')
  await phase(a, 'reply')
  await expect(b.getByRole('timer')).toBeVisible()
  await expect(b.getByRole('timer')).toHaveClass(/urgent/, { timeout: 7500 })
  await expect(a.locator('.debt.mine b')).toHaveText('× 3')
  await expect(firstGlow).toBeVisible()
  await expect(action(a, '摸牌')).toBeEnabled()
  expect(first.game.owed).toBe(3)
})
