import {
  memo,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
} from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PCFSoftShadowMap, PerspectiveCamera } from 'three'
import type { Cue, RoomView } from '../../shared/protocol'
import { reducedMotion } from '../motionPreference'
import { cameraPlan, type Mode, type TableLight } from './layout'
import { usePulse } from './motion'
import { model } from './models'
import { Cat } from './Cat'
import { prepareCardMaps, StillLife, TableCards } from './Cards'
import { Lighting, Pool } from './Light'
import { Room } from './Room'
import { Still } from './Still'

export type StageProps = {
  mode: Mode
  fanSize: number
  room: RoomView | null
  cue?: Cue
  lightRef?: Ref<(value: TableLight) => void>
  onReady: () => void
  covered?: boolean
}
const subscribe = (cb: () => void) => {
  reducedMotion.addEventListener('change', cb)
  return () => reducedMotion.removeEventListener('change', cb)
}
const prefersStill = () => reducedMotion.matches

function World({
  mode,
  fanSize,
  room,
  cue,
  lightRef,
  onReady,
  onLost,
  covered,
}: StageProps & {
  onLost: (lost: boolean) => void
}) {
  const firstFrame = useRef(true)
  const contextLost = useRef(false)
  const touching = useRef<number | null>(null)
  const handSettlesAt = useRef(0)
  const delay = useRef<number | undefined>(undefined)
  const lastShadow = useRef(-10)
  const w = useThree((s) => s.size.width),
    h = useThree((s) => s.size.height)
  const invalidate = useThree((s) => s.invalidate),
    gl = useThree((s) => s.gl)
  // A hover or tap only changes the two ink uniforms. Wake one demand
  // frame, including when reduced motion stops the continuous loop.
  const light = useRef<TableLight>(undefined)
  useImperativeHandle(
    lightRef,
    () => (value) => {
      light.current = value
      invalidate()
    },
    [invalidate],
  )
  const cam = useThree((s) => s.camera) as PerspectiveCamera
  const plan = useMemo(() => cameraPlan(w, h, mode), [w, h, mode])
  const still = useSyncExternalStore(subscribe, prefersStill)
  const pulse = usePulse(cue, still, room?.me)
  const game = room?.game
  const behind = covered || (game?.phase.kind === 'place' && game.turn === room?.me)
  useLayoutEffect(() => prepareCardMaps(gl), [gl])
  useLayoutEffect(() => {
    lastShadow.current = -10
    invalidate()
  }, [plan, room, cue, fanSize, behind, still, invalidate])
  useLayoutEffect(() => {
    cam.fov = (2 * Math.atan(h / (plan.focal * 2)) * 180) / Math.PI
    cam.position.set(0, plan.y, plan.z)
    cam.rotation.x = -plan.pitch
    cam.setViewOffset(w, h, w * 0.5 - plan.cx, h * 0.5 - plan.cy, w, h)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    invalidate()
  }, [plan, cam, w, h, invalidate])
  useEffect(() => {
    const element = gl.domElement
    const fail = (e: Event) => {
      e.preventDefault()
      contextLost.current = true
      onLost(true)
    }
    const restore = () => {
      contextLost.current = false
      lastShadow.current = -10
      prepareCardMaps(gl)
      onLost(false)
      invalidate()
    }
    const visibility = () => {
      touching.current = null
      handSettlesAt.current = 0
      clearTimeout(delay.current)
      delay.current = undefined
      lastShadow.current = -10
      if (document.hidden) pulse.reset()
      else invalidate()
    }
    element.addEventListener('webglcontextlost', fail)
    element.addEventListener('webglcontextrestored', restore)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      element.removeEventListener('webglcontextlost', fail)
      element.removeEventListener('webglcontextrestored', restore)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [gl, onLost, invalidate, pulse])
  useEffect(() => {
    if (still) return
    // Give the compositor headroom for direct manipulation. Only the dim
    // background slows down, never the card following the finger.
    const down = (e: PointerEvent) => {
      if (
        e.pointerType === 'touch' &&
        e.isPrimary &&
        e.target instanceof Element &&
        e.target.closest('.rack')
      )
        touching.current = e.pointerId
    }
    const release = (e: PointerEvent | FocusEvent) => {
      if (touching.current === null || ('pointerId' in e && e.pointerId !== touching.current)) return
      touching.current = null
      // Let the compositor finish the 205ms hand glow transition after release.
      handSettlesAt.current = performance.now() + 210
      invalidate()
    }
    window.addEventListener('pointerdown', down, { passive: true })
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('lostpointercapture', release)
    window.addEventListener('blur', release)
    invalidate()
    return () => {
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('lostpointercapture', release)
      window.removeEventListener('blur', release)
      touching.current = null
      handSettlesAt.current = 0
      clearTimeout(delay.current)
      delay.current = undefined
    }
  }, [still, invalidate])
  useFrame(({ clock }) => {
    // Schedule on the same display ticks as the cards. The demand loop
    // stops on its own in reduced motion or after context loss.
    if (delay.current !== undefined) {
      clearTimeout(delay.current)
      delay.current = undefined
    }
    const t = clock.elapsedTime
    const moving = !still && pulse.moving(t)
    if (!still && !contextLost.current && !document.hidden) {
      const dimmed = behind || touching.current !== null
      if (dimmed || (!moving && clock.oldTime < handSettlesAt.current))
        delay.current = window.setTimeout(() => invalidate(), dimmed ? 40 : 20)
      else invalidate()
    }
    // R3F calls useFrame just before drawing. Wait until that draw has
    // completed before lifting the cover, even when rendering on demand.
    if (firstFrame.current) {
      firstFrame.current = false
      requestAnimationFrame(onReady)
    }
    // Reuse the depth map between slow lamp swings. The table, ink and
    // camera keep rendering at display rate, with full shadows on moves.
    if (lastShadow.current < 0 || (!still && (moving || t - lastShadow.current >= 1 / 30 - 0.002))) {
      gl.shadowMap.needsUpdate = true
      lastShadow.current = t
    }
    // Pivot about the table centre. The far wall moves past the silhouette
    // but the deck and its screen-space tap target stay together.
    const yaw = still ? 0 : Math.sin(t * 0.37) * (plan.hero ? 0.014 : 0.006)
    cam.position.set(
      plan.z * Math.sin(yaw) + pulse.recoil(t, 82) * 0.042,
      plan.y + pulse.recoil(t, 67, Math.PI / 2) * 0.061,
      plan.z * Math.cos(yaw),
    )
    cam.rotation.set(-plan.pitch, yaw, pulse.recoil(t, 56) * 0.015, 'YXZ')
  })
  const danger = game?.phase.kind === 'danger' || game?.phase.kind === 'place'
  const taking = game?.phase.kind === 'blind' && game.turn === room?.me
  return (
    <>
      <color attach="background" args={['#040709']} />
      <Room plan={plan} still={still} />
      <Lighting plan={plan} pulse={pulse} still={still} />
      <Cat
        plan={plan}
        amount={plan.hero ? 5 : taking ? 0 : fanSize}
        still={still}
        watch={!!game && !plan.hero && game.turn !== room?.me}
        danger={!!danger}
        pulse={pulse}
      />
      <mesh geometry={model.table} receiveShadow scale={[plan.table, 1, 0.846]}>
        <meshStandardMaterial vertexColors flatShading roughness={0.98} />
      </mesh>
      <group position={[0, 0, -1.46]} scale={plan.cat}>
        <Pool size={[3.4, 1.83]} opacity={0.83} />
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.847, 0, 0.067]} rotation-y={0.16 * s}>
            <Pool size={[1.26, 0.54]} opacity={0.89} />
          </group>
        ))}
      </group>
      {plan.hero ? (
        <StillLife wide={plan.wide} />
      ) : (
        game && (
          <TableCards
            pile={game.pile}
            stock={game.stockSize}
            pulse={pulse}
            light={light}
            still={still}
          />
        )
      )}
    </>
  )
}

function Stage({ mode, room, cue, fanSize, lightRef, onReady, covered }: StageProps) {
  const [lost, setLost] = useState(false)
  const canvas = useMemo(
    () => (
      <Canvas
        flat
        frameloop="demand"
        shadows={{ type: PCFSoftShadowMap, autoUpdate: false }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: false, powerPreference: 'low-power' }}
        camera={{ near: 0.08, far: 25 }}
      >
        <World
          mode={mode}
          fanSize={fanSize}
          room={room}
          cue={cue}
          lightRef={lightRef}
          onReady={onReady}
          covered={covered}
          onLost={setLost}
        />
      </Canvas>
    ),
    [mode, room, cue, fanSize, lightRef, onReady, covered],
  )
  return (
    <div className="scene" aria-hidden="true">
      {canvas}
      {lost && <Still mode={mode} onReady={onReady} />}
    </div>
  )
}
export default memo(Stage)
