import { test as base, expect, type Locator, type Page } from '@playwright/test'
import { initialConfig, NORMAL, type Card, type Config } from '../shared/cards'
import type { Cue, Phase, RoomView, ServerMessage } from '../shared/protocol'

export { expect }
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const tap = (page: Page, name: string) => button(page, name).tap()
export const action = (page: Page, name: string) =>
  page.locator('.turn-controls').getByRole('button', { name, exact: true })
export const tile = (page: Page, face: Card, rack = 'hand') =>
  page.locator('.rack.' + rack + ' .tile[data-face="' + face + '"]')
export const phase = (page: Page, kind: Phase['kind']) =>
  expect(page.locator('main.game')).toHaveAttribute('data-phase', kind)
export const center = async (locator: Locator) => {
  const box = await locator.boundingBox()
  if (!box) throw new Error('No hit area for ' + locator)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

// Use the saved deck preset supported by the regular lobby. The server still
// performs the complete shuffle, validation, deal and turn negotiation.
export function deck(hand: number, pieces: Partial<Config['counts']> = {}): Config {
  const { counts } = initialConfig()
  for (const id of NORMAL) counts[id] = 0
  counts.defuse = 2
  return { hand, counts: { ...counts, ...pieces } }
}

export class Phone {
  room?: RoomView
  cue?: Cue
  replies = 0
  constructor(
    readonly page: Page,
    errors: string[],
  ) {
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('websocket', (socket) => {
      if (!socket.url().endsWith('/live')) return
      socket.on('framereceived', ({ payload }) => {
        const m: ServerMessage = JSON.parse(payload.toString())
        if (m.type === 'welcome' || m.type === 'state') {
          if (m.room.game?.phase.kind === 'reply') this.replies++
          this.room = m.room
          this.cue = m.type === 'state' ? m.cue : undefined
        }
      })
    })
  }
  get game() {
    if (!this.room?.game) throw new Error('Game has not started')
    return this.room.game
  }
  async open(cfg?: Config) {
    if (cfg)
      await this.page.addInitScript((value) => {
        if (location.protocol !== 'http:' && location.protocol !== 'https:') return
        localStorage.setItem('night.v1.config', JSON.stringify(value))
      }, cfg)
    await this.page.goto('/')
    await tap(this.page, '创建房间')
    await expect(this.page.locator('.room-code')).toBeVisible()
    return this.page.url()
  }
  async join(link: string) {
    await this.page.goto(link)
    await this.page.getByLabel('昵称', { exact: true }).fill('银爪')
    await tap(this.page, '入座')
    await expect(this.page.locator('.lobby')).toBeVisible()
  }
  async play(face: Card, count = 1, label = '出牌') {
    for (let i = 0; i < count; i++) await tile(this.page, face).tap()
    await action(this.page, label).tap()
  }
  async pass() {
    await action(this.page, '放行').tap()
  }
}

async function ready(host: Phone, guest: Phone, again = false) {
  const label = again ? '再来一局' : '准备'
  await Promise.all([tap(host.page, label), tap(guest.page, label)])
  await Promise.all([phase(host.page, 'turn'), phase(guest.page, 'turn')])
  const first =
    (await host.page.locator('main.game').getAttribute('data-turn')) === 'self' ? host : guest
  const second = first === host ? guest : host
  await expect(action(first.page, '摸牌')).toBeEnabled()
  return { first, second }
}

type Table = {
  host: Phone
  guest: Phone
  deal: (config?: Config) => ReturnType<typeof ready>
  ready: (again?: boolean) => ReturnType<typeof ready>
}

export const test = base.extend<{ table: Table }>({
  table: async ({ page, browser, baseURL, isMobile, hasTouch, viewport, reducedMotion }, use) => {
    const errors: string[] = []
    const host = new Phone(page, errors)
    const other = await browser.newContext({ baseURL, isMobile, hasTouch, viewport, reducedMotion })
    const guest = new Phone(await other.newPage(), errors)
    try {
      await use({
        host,
        guest,
        ready: (again = false) => ready(host, guest, again),
        deal: async (config) => {
          await guest.join(await host.open(config))
          return ready(host, guest)
        },
      })
      expect(errors).toEqual([])
    } finally {
      await other.close()
    }
  },
})
