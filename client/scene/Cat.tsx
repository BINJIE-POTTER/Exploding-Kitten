import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DoubleSide, MathUtils, type Group } from 'three'
import { Clutched } from './Cards'
import { eyeSocket, model } from './models'
import { Glow } from './Light'
import type { Pulse } from './motion'
import type { CameraPlan } from './layout'

function Eye({
  side,
  pulse,
  still,
  watch,
}: {
  side: number
  pulse: Pulse
  still: boolean
  watch: boolean
}) {
  const lid = useRef<Group>(null!),
    pupil = useRef<Group>(null!)
  const { center, radius: size, angle } = eyeSocket(side)
  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime
    const blink = still ? 0 : Math.exp(-(((t % 7.55) - 4.1) ** 2) / 0.004)
    const tense = pulse.cue?.kind === 'danger' ? pulse.amount(t) : 0
    const focus = watch ? 0.027 : 0.004
    lid.current.scale.y = 1 - 0.962 * blink + tense * 0.13
    pupil.current.scale.x = 1 + tense * 1.4 + pulse.impact(t) * 2.6
    pupil.current.position.y = MathUtils.damp(pupil.current.position.y, -focus, 5, delta)
    pupil.current.position.x = still ? 0 : 0.009 * Math.sin(t * 0.79) - 0.01 * side
  })
  return (
    <group ref={lid} position={center} rotation-y={angle}>
      <mesh rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[size, size, 0.026, 10]} />
        <meshBasicMaterial color="#ffcf71" />
      </mesh>
      <mesh position-z={0.014} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[size * 0.89, size * 0.89, 0.003, 10]} />
        <meshBasicMaterial color="#ffe095" />
      </mesh>
      <Glow color="#ffab21" opacity={0.22} size={0.68} />
      <group ref={pupil} position-z={0.019}>
        <mesh scale={[0.025, 0.096, 0.014]} rotation-z={0.083}>
          <icosahedronGeometry />
          <meshBasicMaterial color="#150f1b" />
        </mesh>
        <mesh scale={[0.014, 0.02, 0.005]} position={[-0.026, 0.04, -0.001]}>
          <icosahedronGeometry />
          <meshBasicMaterial color="#fffbe8" />
        </mesh>
      </group>
    </group>
  )
}

export function Cat({
  plan,
  amount,
  pulse,
  still,
  watch,
  danger,
}: {
  plan: CameraPlan
  amount: number
  pulse: Pulse
  still: boolean
  watch: boolean
  danger: boolean
}) {
  const head = useRef<Group>(null!),
    cards = useRef<Group>(null!)
  const mouse = useRef({ x: 0, y: 0 })
  useEffect(() => {
    if (still) return
    const move = (e: PointerEvent) => {
      mouse.current.x = MathUtils.clamp(((e.clientX - plan.cx) / innerWidth) * 2, -1, 1)
      mouse.current.y = e.clientY / innerHeight - 0.44
    }
    const clear = () => {
      mouse.current = { x: 0, y: 0 }
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerup', clear)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', clear)
    }
  }, [plan, still])
  const tilt = plan.hero ? (plan.wide ? -0.197 : -0.29) : -0.395
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    const breath = still ? 0 : Math.sin(t * 1.92)
    const recoil = pulse.impact(t)
    const action = pulse.amount(t)
    const peek = pulse.cue?.kind === 'effect' && pulse.cue.action === 'vision'
    const target = danger ? -0.14 : watch ? 0.04 : 0.185
    head.current.position.y = 1.177 + breath * 0.015 + 0.04 * action
    head.current.position.z = 0.137 - recoil * 0.42 + (danger ? 0.08 : 0)
    head.current.rotation.z = MathUtils.damp(
      head.current.rotation.z,
      target + (still ? 0 : Math.sin(t * 0.65) * 0.041) + recoil * 0.21,
      5.7,
      dt,
    )
    head.current.rotation.x = MathUtils.damp(
      head.current.rotation.x,
      tilt + mouse.current.y * 0.096 + (watch ? 0.059 : 0) + (peek ? 0.26 * action : 0) - recoil * 0.26,
      5,
      dt,
    )
    head.current.rotation.y = MathUtils.damp(
      head.current.rotation.y,
      mouse.current.x * 0.133 + (still ? 0 : Math.sin(t * 0.37) * 0.042),
      4.2,
      dt,
    )
    cards.current.position.y = 0.006 * breath + 0.034 * action
    cards.current.rotation.z = 0.035 * action
  })
  return (
    <group position={[0, 0, plan.wide && plan.hero ? -2.21 : -2.08]} scale={plan.cat}>
      <mesh geometry={model.body} castShadow receiveShadow>
        <meshStandardMaterial flatShading roughness={0.85} vertexColors side={DoubleSide} />
      </mesh>
      <group ref={head} position={[-0.013, 1.177, 0.137]} rotation={[tilt, 0, 0.185, 'YXZ']}>
        <mesh geometry={model.head} castShadow receiveShadow>
          <meshStandardMaterial flatShading roughness={0.86} vertexColors side={DoubleSide} />
        </mesh>
        <mesh geometry={model.details}>
          <meshBasicMaterial vertexColors side={DoubleSide} />
        </mesh>
        {[-1, 1].map((s) => (
          <Eye key={s} side={s} pulse={pulse} still={still} watch={watch} />
        ))}
      </group>
      <group ref={cards}>
        <Clutched amount={amount} />
      </group>
    </group>
  )
}
