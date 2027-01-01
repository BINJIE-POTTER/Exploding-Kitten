import type { Card, Config, Effect, InHand, Pair, Seat } from './cards'

export const REPLY_MS = 8_000
export const RECONNECT_MS = 90_000
export const ROOM_LENGTH = 6
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export type Reply = {
  kind: 'reply'
  action: Effect
  cards: InHand[]
  responder: Seat
  vetoes: number
}
export type EndReason = 'explosion' | 'resign' | 'disconnect'
export type Phase =
  | { kind: 'turn' }
  | Reply
  | { kind: 'vision' }
  | { kind: 'blind' }
  | { kind: 'name' }
  | { kind: 'recover' }
  | { kind: 'danger' }
  | { kind: 'place' }
  | { kind: 'over'; winner: Seat; reason: EndReason }

export type Move =
  | { type: 'draw' | 'pass' | 'veto' | 'seen' | 'defuse' | 'resign' }
  | { type: 'play'; cards: InHand[] }
  | { type: 'blind'; index: number }
  | { type: 'name' | 'recover'; card: InHand }
  | { type: 'place'; index: number }

export type Command =
  | { type: 'configure'; config: Config }
  | { type: 'ready'; ready: boolean }
  | { type: 'move'; move: Move }
  | { type: 'leave' }

export type Greeting =
  | { type: 'create'; name: string; config: Config; practice: boolean }
  | { type: 'join'; name: string; code: string }
  | { type: 'resume'; code: string; token: string }
export type ClientMessage =
  Greeting | { type: 'command'; id: number; revision: number; command: Command }

// A cue describes one accepted transition. Private draws are stripped at the room boundary.
export type Cue = { by: Seat } & (
  | { kind: 'start' | 'veto' | 'cancel' | 'danger' | 'defuse' | 'placed' | 'explosion' | 'seen' }
  | { kind: 'draw'; card?: InHand }
  | { kind: 'play'; cards: InHand[]; action: Effect }
  | { kind: 'effect'; action: Effect; played?: InHand[] }
  | { kind: 'taken'; how: 'name' | 'blind' | 'recover'; card: InHand; miss: boolean }
)

export interface GameView {
  turn: Seat
  owed: number
  hand: InHand[]
  rivalSize: number
  stockSize: number
  pile: InHand[]
  phase: Phase
  vision?: Card[]
}
export interface PlayerView {
  name: string
  ready: boolean
  online: boolean
  bot: boolean
}
export interface RoomView {
  code: string
  revision: number
  me: Seat
  host: Seat
  round: number
  config: Config
  players: Pair<PlayerView | null>
  game: GameView | null
  // Absolute server times. While paused the reaction clock is suspended.
  now: number
  replyBy: number | null
  reconnectBy: number | null
}
export type ServerMessage =
  | { type: 'welcome'; token: string; room: RoomView }
  | { type: 'state'; room: RoomView; cue?: Cue; ack?: number }
  | {
      type: 'error'
      message: string
      code: 'full' | 'gone' | 'invalid' | 'stale' | 'busy' | 'denied'
      room?: RoomView
    }
  | { type: 'left'; replacement?: boolean }

export const isLive = (game: Pick<GameView, 'phase'> | null | undefined) =>
  !!game && game.phase.kind !== 'over'
export const actor = (g: Pick<GameView, 'phase' | 'turn'>) =>
  g.phase.kind === 'reply' ? g.phase.responder : g.turn
