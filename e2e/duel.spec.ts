import { test, expect, tap, phase, deck, tile, action, center } from './table'
import { CATS, NORMAL } from '../shared/cards'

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
    await expect(page.locator('.threat')).toBeVisible()
    await expect(action(page, '摸牌')).toHaveCount(0)
    await action(page, '拆解').tap()
    await phase(page, 'place')
    await expect(page.locator('.cut svg')).toHaveCount(1)
    await expect(page.locator('.placement output')).toHaveText('唯一位置')
    await tap(page, '放回')
    await phase(page, 'turn')
  }
  await expect(first.page.locator('.rack .tile')).toHaveCount(0)
  expect(first.game.pile).toEqual(['defuse', 'defuse'])
  await action(first.page, '摸牌').tap()
  await expect(first.page.locator('.blast')).toBeVisible()
  await expect(second.page.locator('.blast')).toBeVisible()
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
  await second.pass()
  await phase(a, 'vision')
  await phase(b, 'vision')
  await expect(a.locator('.vision.local .foresight')).toHaveCount(3)
  await expect(b.locator('.vision.away img')).toHaveCount(3)
  await expect(b.locator('.vision.away img:not(.reverse)')).toHaveCount(0)
  const top = first.game.vision!
  expect([...top].sort()).toEqual(['bomb', 'vision', 'vision'])
  expect(second.game).not.toHaveProperty('vision')
  await a.reload()
  await phase(a, 'vision')
  expect(first.game.vision).toEqual(top)
  await action(a, '收好').tap()
  await action(a, '摸牌').tap()
  if (top[0] === 'bomb') {
    await phase(a, 'danger')
    await action(a, '拆解').tap()
    await tap(a, '底部')
    await expect(a.locator('.placement output')).toHaveText('牌堆底部')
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
  await expect(owner.locator('.fx-draw .draw-mark')).toHaveCount(1)
  await expect(rival.locator('.fx-draw .draw-mark')).toHaveCount(0)
  await expect(rival.locator('.fx-draw img')).toHaveAttribute('src', '/cards/back.svg')
})

test('two matching cats, undo, paginated backs and a glide across the last group', async ({
  table,
}) => {
  const { first, second } = await table.deal(deck(23, { candle: 44 }))
  const a = first.page
  await a.setViewportSize({ width: 320, height: 568 })
  await tile(a, 'candle').tap()
  await expect(action(a, '继续选牌')).toBeDisabled()
  await tile(a, 'candle').tap()
  await expect(action(a, '盲抽')).toBeEnabled()
  await tile(a, 'candle').tap()
  await expect(action(a, '点名')).toBeEnabled()
  await tap(a, '撤回上一张')
  await expect(a.locator('.selection button')).toHaveCount(2)
  await action(a, '盲抽').tap()
  await second.pass()
  await phase(a, 'blind')
  const backs = a.locator('.rack.blind .tile')
  await expect(backs).toHaveCount(18)
  await expect(a.locator('.rack.blind img:not([src="/cards/back.svg"])')).toHaveCount(0)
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
  await expect(action(a, '抽一张')).toBeDisabled()
  await backs.last().tap()
  await action(a, '抽一张').tap()
  await phase(a, 'turn')
  expect(first.game.hand).toHaveLength(22)
  expect(first.game.rivalSize).toBe(22)
  expect(first.cue).toMatchObject({ kind: 'taken', how: 'blind', miss: false })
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
  await expect(a.locator('.inspection .detail')).toContainText('打乱摸牌堆')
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
    await second.pass()
    await phase(a, 'name')
    await expect(a.locator('.rack.name .tile')).toHaveCount(2)
    await tile(a, 'defuse', 'name').tap()
    await action(a, '点名').tap()
    await phase(a, 'turn')
    expect(first.cue).toMatchObject({ kind: 'taken', how: 'name', card: 'defuse', miss })
  }
  expect(first.game.pile).toHaveLength(6)
  expect(first.game.hand).toEqual(['defuse', 'defuse'])
  expect(first.game.rivalSize).toBe(6)
})

test('five different cats recover a defuse spent by the other player', async ({ table }) => {
  const { first, second } = await table.deal(deck(101, Object.fromEntries(CATS.map((c) => [c, 40]))))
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
  await first.pass()
  await phase(b, 'recover')
  await expect(b.locator('.rack.recover .tile')).toHaveCount(6)
  await tile(b, 'defuse', 'recover').tap()
  await action(b, '取回').tap()
  await phase(b, 'turn')
  expect(second.game.hand.filter((c) => c === 'defuse')).toHaveLength(2)
  expect([...second.game.pile].sort()).toEqual([...CATS].sort())
  await expect.poll(() => first.game.pile).toEqual(second.game.pile)
})

test('two rows, shuffle, hook, veto chain, attack stacking, skip and automatic pass', async ({
  table,
}) => {
  const { first, second } = await table.deal(
    deck(221, Object.fromEntries(NORMAL.map((id) => [id, 40]))),
  )
  const a = first.page,
    b = second.page
  await expect(a.locator('.rack.hand .tile')).toHaveCount(12)
  await a.setViewportSize({ width: 375, height: 667 })
  await tile(a, 'mirror').tap()
  await tap(a, '清空选择')
  await first.play('shuffle')
  await second.pass()
  await expect(a.locator('.shuffle-show img')).toHaveCount(12)
  await first.play('hook')
  await second.pass()
  await phase(a, 'blind')
  await a.locator('.rack.blind .tile').first().tap()
  await action(a, '抽一张').tap()
  await phase(a, 'turn')
  await first.play('attack')
  await action(b, '否决').tap()
  await first.pass()
  await phase(a, 'turn')
  expect(first.game.owed).toBe(0)
  await first.play('attack')
  await action(b, '否决').tap()
  await action(a, '反否决').tap()
  await second.pass()
  await expect(b.locator('.debt.mine b')).toHaveText('× 2')
  await second.play('attack')
  await first.pass()
  await expect(a.locator('.debt.mine b')).toHaveText('× 4')
  await first.play('skip')
  await phase(a, 'reply')
  await expect(b.getByRole('timer')).toBeVisible()
  await expect(a.locator('.debt.mine b')).toHaveText('× 3')
  await expect(action(a, '摸牌')).toBeEnabled()
  expect(first.game.owed).toBe(3)
})
