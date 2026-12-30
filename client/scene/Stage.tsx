import { memo, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PCFSoftShadowMap, PerspectiveCamera } from 'three'
import type { Cue, RoomView } from '../../shared/protocol'
import { cameraPlan, type Mode } from './layout'
import { usePulse } from './motion'
import { model } from './models'
import { Cat } from './Cat'
import { StillLife, TableCards } from './Cards'
import { Lighting, Pool } from './Light'
import { Room } from './Room'
import { Still } from './Still'

type Props = { mode: Mode; room: RoomView | null; cue?: Cue }
const query = matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (cb: () => void) => {
  query.addEventListener('change', cb)
  return () => query.removeEventListener('change', cb)
}
const prefersStill = () => query.matches

function World({ mode, room, cue, onLost }: Props & { onLost: (lost: boolean) => void }) {
  const w = useThree((s) => s.size.width),
    h = useThree((s) => s.size.height)
  const invalidate = useThree((s) => s.invalidate),
    gl = useThree((s) => s.gl)
  const cam = useThree((s) => s.camera) as PerspectiveCamera
  const plan = useMemo(() => cameraPlan(w, h, mode), [w, h, mode])
  const still = useSyncExternalStore(subscribe, prefersStill)
  const pulse = usePulse(cue, still)
  const game = room?.game
  const [shuffling, setShuffle] = useState(false)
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
      onLost(true)
    }
    const restore = () => {
      onLost(false)
      invalidate()
    }
    element.addEventListener('webglcontextlost', fail)
    element.addEventListener('webglcontextrestored', restore)
    return () => {
      element.removeEventListener('webglcontextlost', fail)
      element.removeEventListener('webglcontextrestored', restore)
    }
  }, [gl, onLost, invalidate])
  useEffect(() => {
    if (still || cue?.kind !== 'effect' || cue.action !== 'shuffle') {
      setShuffle(false)
      return
    }
    setShuffle(true)
    const id = setTimeout(() => setShuffle(false), 930)
    return () => clearTimeout(id)
  }, [cue, still])
  useEffect(() => {
    if (still) return
    // Animate at a modest rate, independent of pointer events and the HUD.
    let task = 0,
      prev = -Infinity
    const draw = (timestamp: number) => {
      if (timestamp - prev >= 1000 / 36) {
        prev = timestamp
        invalidate()
      }
      task = requestAnimationFrame(draw)
    }
    task = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(task)
  }, [invalidate, still])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const bump = pulse.impact(t)
    // Pivot about the table centre. The far wall moves past the silhouette
    // but the deck and its screen-space tap target stay together.
    const yaw = still ? 0 : Math.sin(t * 0.37) * (plan.hero ? 0.014 : 0.006)
    cam.position.set(
      plan.z * Math.sin(yaw) + bump * 0.042 * Math.sin(t * 82),
      plan.y + bump * 0.061 * Math.cos(t * 67),
      plan.z * Math.cos(yaw),
    )
    cam.rotation.set(-plan.pitch, yaw, bump * 0.015 * Math.sin(t * 56), 'YXZ')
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
        amount={plan.hero ? 5 : taking ? 0 : (game?.rivalSize ?? 0)}
        still={still}
        watch={!!game && !plan.hero && game.turn !== room?.me}
        danger={!!danger}
        pulse={pulse}
      />
      <mesh geometry={model.table} receiveShadow scale={[plan.table, 1, 0.846]}>
        <meshStandardMaterial vertexColors flatShading roughness={0.89} />
      </mesh>
      <group position={[0, 0, -1.46]} scale={plan.cat}>
        <Pool size={[3.12, 1.58]} opacity={0.65} />
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.847, 0, 0.067]} rotation-y={0.16 * s}>
            <Pool size={[1.26, 0.54]} opacity={0.89} />
          </group>
        ))}
      </group>
      {plan.hero ? (
        <StillLife wide={plan.wide} />
      ) : (
        game && <TableCards pile={game.pile} stock={game.stockSize} shuffle={shuffling} />
      )}
    </>
  )
}

function Stage(props: Props) {
  const [lost, setLost] = useState(false)
  if (typeof WebGL2RenderingContext === 'undefined') return <Still mode={props.mode} />
  return (
    <div className="scene" aria-hidden="true">
      <Canvas
        flat
        frameloop="demand"
        shadows={{ type: PCFSoftShadowMap }}
        dpr={[1, Math.min(devicePixelRatio, innerWidth < 700 ? 2 : 1.5)]}
        gl={{ antialias: true, alpha: false, powerPreference: 'low-power' }}
        camera={{ near: 0.08, far: 25 }}
      >
        <World {...props} onLost={setLost} />
      </Canvas>
      {lost && <Still mode={props.mode} />}
    </div>
  )
}
export default memo(Stage)
