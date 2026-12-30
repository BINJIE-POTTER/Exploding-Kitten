import { NORMAL } from '../shared/cards'
import { expect, test, action, tap, tile, phase, deck } from './table'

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
  await second.pass()
  await phase(a, 'turn')
  await expect(a.locator('.pile img')).toHaveAttribute('src', '/cards/leap.svg')
  await signal.evaluate((ext) => ext!.restoreContext())
  await expect(a.locator('.fallback')).toHaveCount(0)
  await expect(canvas).toBeVisible()
  await expect(action(second.page, '摸牌')).toBeEnabled()
  expect(first.game.pile).toEqual(['skip'])
})

test('placement depth and precise step buttons stay private during a refresh', async ({ table }) => {
  const { first, second } = await table.deal(deck(1, { bomb: 9 }))
  const a = first.page,
    b = second.page
  await action(a, '摸牌').tap()
  await action(a, '拆解').tap()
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
  expect(second.game.stockSize).toEqual(9)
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
  await expect(action(a, '盲抽')).toBeEnabled()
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
  const { first } = await table.deal(deck(221, Object.fromEntries(NORMAL.map((id) => [id, 40]))))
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
            return (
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
    await expect(a.locator('.selection button')).toHaveAccessibleName('退回索取')
    await tap(a, '清空选择')
  }
})
