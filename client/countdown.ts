import { useLayoutEffect, useState, type RefObject } from 'react'
import { reducedMotion } from './motionPreference'

// Both clocks use an absolute deadline adjusted to local time. The bar runs
// on the compositor, and React only needs the next visible whole second.
export function useCountdown(
  deadline: number | null,
  duration: number,
  bar?: RefObject<HTMLElement | null>,
) {
  const [seconds, setSeconds] = useState(0)
  useLayoutEffect(() => {
    if (deadline === null) return
    const meter = bar?.current
    let timer: number
    let animation: Animation | undefined
    const remaining = () => Math.max(0, Math.min(duration, deadline - Date.now()))
    const scale = (ms: number) => 'scaleX(' + ms / duration + ')'
    const tick = () => {
      const ms = remaining()
      const next = Math.ceil(ms / 1000)
      setSeconds(next)
      if (meter && !animation) meter.style.transform = scale(ms)
      if (next) timer = window.setTimeout(tick, ms - (next - 1) * 1000 + 1)
    }
    const cancel = () => {
      clearTimeout(timer)
      animation?.cancel()
      animation = undefined
    }
    const sync = () => {
      cancel()
      if (document.hidden) return
      const ms = remaining()
      if (meter && !reducedMotion.matches && ms > 0)
        animation = meter.animate([{ transform: scale(ms) }, { transform: scale(0) }], {
          duration: ms,
          fill: 'forwards',
        })
      tick()
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    if (meter) reducedMotion.addEventListener('change', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      if (meter) reducedMotion.removeEventListener('change', sync)
      cancel()
    }
  }, [deadline, duration, bar])
  return seconds
}
