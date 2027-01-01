import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { DoubleSide, MathUtils, type Group, type Mesh } from 'three'
import { Clutched, fanSize } from './Cards'
import { eyeSocket, catModel } from './catModel'
import { Glow } from './Light'
import type { Pulse } from './motion'
import { catDepth, type CameraPlan } from './layout'

type Mood = {
  pulse: Pulse
  still: boolean
  watch: boolean
  danger: boolean
}
function Eye({ side, pulse, still, watch, danger }: Mood & { side: number }) {
  const lid = useRef<Group>(null!),
    pupil = useRef<Mesh>(null!)
  const { center, radius, angle } = eyeSocket(side)
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    const phase = t % 15.6
    const shut = (when: number) => Math.exp(-((phase - when - side * 0.019) ** 2 / 0.007))
    const blink = still || danger ? 0 : shut(6.77) + shut(12.41) + shut(12.77)
    const tense = danger ? 1 : 0
    lid.current.scale.y = (1 - blink * 0.994) * (1 + 0.15 * tense)
    pupil.current.scale.x = 0.16 + tense * 0.057 + pulse.impact(t) * 0.43
    pupil.current.position.y = still
      ? 0
      : MathUtils.damp(pupil.current.position.y, watch ? -0.17 : -0.023, 7, dt)
    pupil.current.position.x = -0.065 * side + (still ? 0 : 0.064 * Math.tanh(5 * Math.sin(1.017 * t)))
  })
  return (
    <group ref={lid} position={center} rotation={[0, angle, side * 0.12]}>
      <group scale={radius} position-z={0.004}>
        <mesh geometry={catModel.iris}>
          <meshBasicMaterial vertexColors side={DoubleSide} />
        </mesh>
        <mesh ref={pupil} position-z={0.113} scale={[0.16, 0.715, 0.064]} rotation-z={side * -0.075}>
          <icosahedronGeometry />
          <meshBasicMaterial color="#030608" />
        </mesh>
      </group>
      <group position-z={0.025}>
        <Glow color="#ffe29c" opacity={0.134} size={0.514} />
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
}: Mood & {
  plan: CameraPlan
  amount: number
}) {
  const fan = fanSize(amount)
  const reach = fan.count ? 1.106 - fan.spread * 0.345 : 0.82
  const body = useRef<Mesh>(null!),
    arms = useRef<Group>(null!),
    head = useRef<Group>(null!),
    teeth = useRef<Mesh>(null!),
    cards = useRef<Group>(null!)
  const mouse = useRef({ x: 0, y: 0 })
  const size = useThree((state) => state.size)
  useEffect(() => {
    if (still) return
    const move = (e: PointerEvent) => {
      mouse.current.x = MathUtils.clamp(((e.clientX - plan.cx) / size.width) * 2, -1, 1)
      mouse.current.y = e.clientY / size.height - 0.44
    }
    const clear = () => {
      mouse.current = { x: 0, y: 0 }
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerup', clear)
    window.addEventListener('pointercancel', clear)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', clear)
      window.removeEventListener('pointercancel', clear)
      window.removeEventListener('blur', clear)
      clear()
    }
  }, [plan, size, still])
  const tilt = plan.hero ? (plan.wide ? -0.164 : -0.271) : -0.401
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    const breath = still ? 0 : Math.sin(t * 1.34) * 0.85 + 0.15 * Math.sin(t * 2.68)
    const recoil = pulse.impact(t)
    const action = pulse.amount(t)
    const peek = pulse.cue?.kind === 'effect' && pulse.cue.action === 'vision'
    // A long still look, then a quick change of angle. The paws stay planted.
    const cock = still ? 0 : MathUtils.smoothstep(Math.cos(t * 0.504 + 1.2), 0.74, 0.985)
    const target = danger ? -0.205 : watch ? 0.04 : 0.174 - cock * 0.278
    const follow = (v: number, next: number, speed: number) =>
      still ? next : MathUtils.damp(v, next, speed, dt)
    body.current.scale.y = 1 + 0.018 * breath
    head.current.position.y = 1.292 + breath * 0.019 + 0.029 * action
    head.current.position.z = follow(
      head.current.position.z,
      0.181 - recoil * 0.52 + (danger ? 0.167 : 0),
      8,
    )
    head.current.rotation.z = follow(
      head.current.rotation.z,
      target + breath * 0.017 + recoil * 0.21,
      7,
    )
    head.current.rotation.x = follow(
      head.current.rotation.x,
      tilt + mouse.current.y * 0.095 + (watch ? 0.059 : 0) + (peek ? 0.26 * action : 0) - recoil * 0.26,
      5,
    )
    head.current.rotation.y = follow(
      head.current.rotation.y,
      mouse.current.x * 0.145 + (still ? 0 : Math.sin(t * 0.39) * 0.046),
      4.8,
    )
    teeth.current.scale.y = follow(teeth.current.scale.y, danger ? 1.147 : 1 + breath * 0.012, 4)
    cards.current.position.y = 0.004 * breath + 0.029 * action
    cards.current.rotation.z = 0.035 * action
    for (const arm of arms.current.children) {
      const side = Math.sign(arm.position.x)
      arm.scale.x = follow(arm.scale.x, side * reach, 14)
      arm.rotation.z = -side * cards.current.position.y - 0.014 * action
    }
  })
  return (
    <group name="Black_cat" position={[0, 0, catDepth(plan)]} scale={plan.cat}>
      <mesh ref={body} name="Body" geometry={catModel.body} castShadow receiveShadow>
        <meshLambertMaterial vertexColors side={DoubleSide} />
      </mesh>
      <group
        name="Head"
        ref={head}
        position={[-0.013, 1.292, 0.181]}
        rotation={[tilt, 0, 0.174, 'YXZ']}
      >
        <mesh geometry={catModel.head} castShadow receiveShadow>
          <meshLambertMaterial vertexColors side={DoubleSide} />
        </mesh>
        <mesh ref={teeth} name="Smile" geometry={catModel.teeth}>
          <meshBasicMaterial vertexColors side={DoubleSide} />
        </mesh>
        {[-1, 1].map((s) => (
          <Eye key={s} side={s} pulse={pulse} still={still} watch={watch} danger={danger} />
        ))}
      </group>
      <group ref={cards}>
        <Clutched {...fan} />
      </group>
      <group ref={arms}>
        {[-1, 1].map((s) => (
          <mesh
            key={s}
            name={s < 0 ? 'Left_paw' : 'Right_paw'}
            position={[s * 1.219, 0.129, 0.562]}
            rotation-y={0.026}
            scale-x={s}
            geometry={catModel.forearm}
            castShadow
            receiveShadow
          >
            <meshLambertMaterial vertexColors side={DoubleSide} />
          </mesh>
        ))}
      </group>
    </group>
  )
}
