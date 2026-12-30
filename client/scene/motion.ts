import { useLayoutEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import type { Cue } from '../../shared/protocol'

// Read once per frame without driving React renders.
export class Pulse {
  cue?: Cue
  start = -10
  reduced = false
  amount(time: number, duration = 1.2) {
    if (this.reduced) return 0
    const progress = Math.min(1, Math.max(0, (time - this.start) / duration))
    return Math.sin(Math.PI * Math.sqrt(progress)) * (1 - progress * 0.35)
  }
  impact(time: number) {
    const cue = this.cue
    if (cue?.kind === 'explosion') return this.amount(time - 0.16, 1.64)
    if (cue?.kind === 'effect' && cue.action === 'attack') return this.amount(time, 0.87) * 0.35
    return 0
  }
}

export function usePulse(cue: Cue | undefined, reduced: boolean) {
  const clock = useThree((s) => s.clock)
  const pulse = useMemo(() => new Pulse(), [])
  useLayoutEffect(() => {
    pulse.reduced = reduced
    pulse.cue = cue
    pulse.start = clock.elapsedTime
  }, [pulse, clock, reduced, cue])
  return pulse
}
