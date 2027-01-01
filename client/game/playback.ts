import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Cue, RoomView } from '../../shared/protocol'
import { reducedMotion, skipMotion } from '../motionPreference'
import type { Frame } from '../session'
import type { Arrival, Departure, cardPosition } from './Flight'
import { lockTime } from './timing'

export type Clip = { cue: Cue; revision: number; stock: number }

// Keep the source, identity and lifetime of each transfer together.
// Only the top card of a blind pick starts at the player's preview.
export function transfers(
  clips: Clip[],
  { me, revision }: RoomView,
  latest: Cue | undefined,
  preview?: ReturnType<typeof cardPosition>,
) {
  let received: Arrival | undefined
  let departed: Departure | undefined
  let returning: Clip | undefined
  let gathering: Clip | undefined
  for (const clip of clips) {
    const { cue, revision, stock } = clip
    if (cue.kind === 'seen') gathering = clip
    if (cue.kind === 'placed' && cue.by === me) returning = clip
    if (cue.kind === 'draw' && cue.by === me && cue.card)
      received = { face: cue.card, revision, source: { kind: 'draw', stock } }
    if (cue.kind !== 'taken' || cue.miss || cue.how === 'recover') continue
    const card = { face: cue.card, revision }
    if (cue.by === me)
      received = {
        ...card,
        source: { kind: 'taken', preview: cue.how === 'blind' ? preview : undefined },
      }
    else departed = card
  }
  // Keep the resting stack marked until the next move, even if motion was
  // skipped. It no longer needs a second print or a retained animation.
  if (
    !received &&
    latest?.by === me &&
    (latest.kind === 'draw' || (latest.kind === 'taken' && !latest.miss)) &&
    latest.card
  )
    received = { face: latest.card, revision }
  return { received, departed, returning, gathering }
}

function finiteAnimations(node: Element) {
  return node
    .getAnimations({ subtree: true })
    .filter((a) => a.playState !== 'finished' && Number.isFinite(a.effect?.getComputedTiming().endTime))
}

// Keep only the visual part of an accepted move alive through its last
// paint. A new turn, a veto deadline and all input use the live snapshot.
export function usePlayback(live: Frame, root: RefObject<HTMLElement | null>, ready: boolean) {
  const { room, cue } = live
  const game = room?.game
  const enabled =
    ready &&
    live.status === 'live' &&
    !room?.reconnectBy &&
    !!game &&
    (game.phase.kind !== 'over' || game.phase.reason === 'explosion')
  const [running, setRunning] = useState<Clip[]>([])
  const [finished, setFinished] = useState<Cue>()
  const cancels = useRef(new Set<() => void>())
  const latest = useRef(cue)
  const revision = room?.revision
  const stock = game?.stockSize
  const current = useMemo(
    () => (cue && revision != null && stock != null ? { cue, revision, stock } : undefined),
    [cue, revision, stock],
  )

  useLayoutEffect(() => {
    const reset = () => {
      for (const stop of cancels.current) stop()
      cancels.current.clear()
      setRunning((list) => (list.length ? [] : list))
    }
    const skip = () => {
      if (!skipMotion()) return
      // Settle a paused flight and its count before the page becomes
      // interactive again. Leave the server's reply timer alone.
      for (const node of root.current?.querySelectorAll('.rack, .motion, .vision') ?? []) {
        for (const a of finiteAnimations(node)) if (a.playbackRate) a.finish()
      }
      reset()
      setFinished(latest.current)
    }
    document.addEventListener('visibilitychange', skip)
    reducedMotion.addEventListener('change', skip)
    return () => {
      document.removeEventListener('visibilitychange', skip)
      reducedMotion.removeEventListener('change', skip)
      reset()
    }
  }, [enabled, room?.code, room?.round, root])

  useLayoutEffect(() => {
    latest.current = cue
    if (!enabled || !cue || !current) return
    const ms = lockTime(cue)
    if (!ms) return
    if (skipMotion()) {
      setFinished(cue)
      return
    }
    setRunning((list) => [...list, current])
    let timer: number, next: number
    const stop = () => {
      cancelAnimationFrame(start)
      cancelAnimationFrame(next)
      clearTimeout(timer)
      cancels.current.delete(stop)
    }
    const finish = () => {
      if (!cancels.current.has(stop)) return
      stop()
      setRunning((list) => list.filter((item) => item !== current))
      if (latest.current === cue) setFinished(cue)
    }
    // The duration can expire one frame before a finish callback commits
    // the new stack count. Observe this move's own flight, never a later one.
    const start = requestAnimationFrame(() => {
      const nodes = root.current?.querySelectorAll('[data-flight="' + current.revision + '"]')
      const flights = Array.from(nodes ?? []).flatMap(finiteAnimations)
      const landed = Promise.allSettled(flights.map((a) => a.finished))
      timer = window.setTimeout(() => {
        void landed.then(() => {
          if (cancels.current.has(stop)) next = requestAnimationFrame(finish)
        })
      }, ms)
    })
    cancels.current.add(stop)
  }, [cue, current, enabled, root])

  const animating = enabled && !!cue && !!lockTime(cue) && cue !== finished && !skipMotion()
  const clips = useMemo(() => {
    const visible = enabled ? running : []
    return animating && current && !visible.includes(current) ? [...visible, current] : visible
  }, [running, enabled, current, animating])
  const exploding =
    game?.phase.kind === 'over' &&
    game.phase.reason === 'explosion' &&
    !skipMotion() &&
    clips.some((clip) => clip.cue.kind === 'explosion')
  // Both renderers must add an opponent's card only once it has reached
  // the fan. Game rules and blind choices still use the live count.
  const airborne = clips.filter(
    ({ cue: event }) =>
      event.by !== room?.me &&
      (event.kind === 'draw' || (event.kind === 'taken' && !event.miss && event.how !== 'recover')),
  ).length
  const fanSize = Math.max(0, (game?.rivalSize ?? 0) - airborne)
  return { clips, animating, exploding, fanSize }
}
