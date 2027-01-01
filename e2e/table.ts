import { test as base, expect, type Locator, type Page } from '@playwright/test'
import {
  CARDS,
  configError,
  countOf,
  initialConfig,
  NORMAL,
  type Card,
  type Config,
} from '../shared/cards'
import { Rooms, type Peer } from '../server/rooms'
import type { Position } from './positions'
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
        this.receive(JSON.parse(payload.toString()))
      })
    })
  }
  receive(m: ServerMessage) {
    if (m.type === 'welcome' || m.type === 'state') {
      if (m.room.game?.phase.kind === 'reply') this.replies++
      this.room = m.room
      this.cue = m.type === 'state' ? m.cue : undefined
    }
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
    await action(this.page, '继续').tap()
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
  position: (position: Position) => ReturnType<typeof ready>
  ready: (again?: boolean) => ReturnType<typeof ready>
}

export const test = base.extend<{ table: Table }>({
  table: async (
    { page, browser, baseURL, isMobile, hasTouch, viewport, reducedMotion, deviceScaleFactor },
    use,
  ) => {
    const errors: string[] = []
    const host = new Phone(page, errors)
    const other = await browser.newContext({
      baseURL,
      isMobile,
      hasTouch,
      viewport,
      reducedMotion,
      deviceScaleFactor,
    })
    const guest = new Phone(await other.newPage(), errors)
    let timer: ReturnType<typeof setInterval> | undefined
    try {
      await use({
        host,
        guest,
        ready: (again = false) => ready(host, guest, again),
        deal: async (config) => {
          if (config) expect(configError(config)).toBeNull()
          await guest.join(await host.open(config))
          return ready(host, guest)
        },
        // Exact mid-game hands for visual tests. Keep the real turn, privacy,
        // reconnection and timer logic, with no debug messages on the wire.
        position: async ({ hands, stock }) => {
          const config = deck(1)
          const cards = [...hands.flat(), ...stock]
          for (const id of CARDS) config.counts[id] = countOf(cards, id)
          expect(configError(config)).toBeNull()
          const rooms = new Rooms(1, (_, turn) => ({
            turn,
            hands: turn === 0 ? hands : [hands[1], hands[0]],
            stock,
            pile: [],
            owed: 0,
            phase: { kind: 'turn' },
          }))
          for (const phone of [host, guest]) {
            await phone.page.routeWebSocket('**/live', (socket) => {
              const peer: Peer = {
                send(message) {
                  phone.receive(message)
                  socket.send(JSON.stringify(message))
                },
                close() {
                  void socket.close()
                },
              }
              socket.onMessage((data) => rooms.receive(peer, JSON.parse(data.toString())))
              socket.onClose(() => rooms.disconnect(peer))
            })
          }
          timer = setInterval(() => rooms.tick(), 50)
          await guest.join(await host.open(config))
          return ready(host, guest)
        },
      })
      expect(errors).toEqual([])
    } finally {
      clearInterval(timer)
      await other.close()
    }
  },
})
