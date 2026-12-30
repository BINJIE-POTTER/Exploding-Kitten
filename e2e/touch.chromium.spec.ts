import { NORMAL } from '../shared/cards'
import { expect, test, tile, deck, center } from './table'

test('touch glide, second finger and touch cancellation use the primary endpoint', async ({
  table,
}) => {
  const { first } = await table.deal(deck(221, Object.fromEntries(NORMAL.map((id) => [id, 40]))))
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
