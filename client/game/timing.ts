import type { Cue } from '../../shared/protocol'

export const DRAW_MS = 660
export const TAKE_MS = 840
export const SHUFFLE_MS = 1280
export const VISION_STAGGER = 115
export const VISION_GATHER_MS = 310
export const BOMB_REVEAL_MS = 320
export const ATTACK_HIT_MS = 140
export const RETURN_MS = 540
const EXPLOSION_MS = 1750

export function lockTime(cue: Cue) {
  switch (cue.kind) {
    case 'draw':
      return DRAW_MS
    case 'taken':
      return cue.miss || cue.how === 'recover' ? 0 : TAKE_MS
    case 'danger':
      return 510
    case 'placed':
      return RETURN_MS
    case 'seen':
      return VISION_GATHER_MS
    case 'explosion':
      return EXPLOSION_MS
    case 'defuse':
      return 940
    case 'effect':
      if (cue.action === 'shuffle') return SHUFFLE_MS
      if (cue.action === 'attack' || cue.action === 'skip') return 780
      return 595
    case 'start':
      return 580
    case 'cancel':
      return 560
    default:
      return 0
  }
}
