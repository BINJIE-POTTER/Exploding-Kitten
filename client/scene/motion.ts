import { useLayoutEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { other, type Seat } from '../../shared/cards'
import type { Cue } from '../../shared/protocol'
import { ATTACK_HIT_MS, BOMB_REVEAL_MS, RETURN_MS, SHUFFLE_MS } from '../game/timing'

// The camera and lamp reach their peak on the same beat as the sound.
const ATTACK_PEAK = ATTACK_HIT_MS / 1000
const ATTACK_SETTLE = 0.62

// Read once per frame without driving React renders.
export class Pulse {
  cue?: Cue
  start = -10
  danger = -10
  shuffle = -10
  placed = -10
  private strike = -10
  private blast = false
  reduced = false

  constructor(private readonly me: Seat | undefined) {}

  reset() {
    this.start = this.danger = this.shuffle = this.placed = this.strike = -10
    this.blast = false
  }

  // A fast reply can arrive while the previous cards are still airborne.
  // Keep their contact shadow and light on the same clock as their flight.
  setCue(cue: Cue | undefined, time: number, reduced: boolean) {
    const changed = this.cue !== cue
    this.cue = cue
    this.reduced = reduced
    if (reduced || !cue) return this.reset()
    if (!changed) return
    if (cue.kind === 'start') this.reset()
    this.start = time
    if (cue.kind === 'danger') this.danger = time
    if (cue.kind === 'effect' && cue.action === 'shuffle') this.shuffle = time
    if (cue.kind === 'placed') this.placed = time
    if (cue.kind === 'draw' || cue.kind === 'danger' || cue.kind === 'explosion') this.placed = -10
    if (cue.kind === 'explosion' || (cue.kind === 'effect' && cue.action === 'attack')) {
      // Both seats receive the resolved play. Only the recipient takes the
      // hit, and passing it back clears any remaining recoil on this side.
      this.blast = cue.kind === 'explosion'
      this.strike = this.blast || this.me === other(cue.by) ? time : -10
    }
  }

  moving(time: number) {
    return (
      time - this.start < 0.45 ||
      time - this.shuffle < SHUFFLE_MS / 1000 ||
      time - this.placed < RETURN_MS / 1000 ||
      time - this.strike < (this.blast ? 1.8 : ATTACK_SETTLE)
    )
  }

  amount(time: number, duration = 1.2, start = this.start) {
    if (this.reduced) return 0
    const progress = Math.min(1, Math.max(0, (time - start) / duration))
    if (progress === 1) return 0
    return Math.sin(Math.PI * Math.sqrt(progress)) * (1 - progress * 0.35)
  }
  impact(time: number) {
    if (this.blast) {
      const reveal = BOMB_REVEAL_MS / 1000
      return this.amount(time - reveal - 0.16, 1.64 - reveal, this.strike)
    }
    const elapsed = time - this.strike
    if (this.reduced || elapsed <= 0 || elapsed >= ATTACK_SETTLE) return 0
    const t =
      elapsed < ATTACK_PEAK
        ? elapsed / ATTACK_PEAK
        : (ATTACK_SETTLE - elapsed) / (ATTACK_SETTLE - ATTACK_PEAK)
    return 0.32 * t * t * (3 - 2 * t)
  }

  // A slash pushes the camera and lamp in one direction. Only the blast
  // oscillates, even if another cue arrives before the recoil has settled.
  recoil(time: number, frequency: number, phase = 0) {
    const strength = this.impact(time)
    return this.blast ? strength * Math.sin(time * frequency + phase) : strength
  }
}

export function usePulse(cue: Cue | undefined, reduced: boolean, me: Seat | undefined) {
  const clock = useThree((s) => s.clock)
  const pulse = useMemo(() => new Pulse(me), [me])
  useLayoutEffect(() => {
    // A demand frame can be old after a hidden tab or a covered table.
    // Date the new cue without consuming the next render's delta.
    const sinceFrame = clock.running ? (performance.now() - clock.oldTime) / 1000 : 0
    // Keep the cue identity when skipping clips so resuming animation
    // cannot replay the previous shuffle or impact.
    pulse.setCue(cue, clock.elapsedTime + sinceFrame, reduced)
    if (document.hidden) pulse.reset()
  }, [pulse, clock, reduced, cue])
  return pulse
}
