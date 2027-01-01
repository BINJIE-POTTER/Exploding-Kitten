import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  DoubleSide,
  MathUtils,
  Matrix4,
  SRGBColorSpace,
  Texture,
  type Group,
  type InstancedMesh,
  type MeshBasicMaterial,
  type WebGLRenderer,
} from 'three'
import { cardPrint } from '../assets'
import { CARDS, type Face, type InHand } from '../../shared/cards'
import { STACK_WIDTH, STACK_X, STACK_Z, stockHeight, type TableLight } from './layout'
import { CardInk, PileMark, InkLight } from './CardInk'
import { Solid, type Point } from './solid'
import { Pool } from './Light'
import type { Pulse } from './motion'
import { RETURN_MS, SHUFFLE_MS } from '../game/timing'

const maps = new Map<Face, Texture>()
function cardMap(which: Face) {
  const cached = maps.get(which)
  if (cached) return cached
  const map = new Texture(cardPrint(which))
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  map.needsUpdate = true
  maps.set(which, map)
  return map
}

// Upload all prints behind the loading screen. Otherwise the first time a
// card reaches the discard pile it can stall the hand changing above it.
export function prepareCardMaps(renderer: WebGLRenderer) {
  for (const face of ['back', ...CARDS] as const) {
    const texture = cardMap(face)
    if (texture.image?.naturalWidth) renderer.initTexture(texture)
  }
}

function FacePlane({ which, light }: { which: Face; light?: InkLight }) {
  const map = cardMap(which)
  return (
    <mesh position-z={0.011}>
      <planeGeometry args={[1, 1.6]} />
      {light ? (
        <CardInk map={map} back={which === 'back'} light={light} />
      ) : (
        <meshBasicMaterial map={map} alphaTest={0.55} color="#f1d9b5" toneMapped={false} />
      )}
    </mesh>
  )
}

function Card3D({
  which,
  position,
  angle = 0,
  light,
}: {
  which: Face
  position: Point
  angle?: number
  light?: InkLight
}) {
  return (
    <group position={position} rotation={[-Math.PI / 2, 0, angle]} scale={STACK_WIDTH}>
      <mesh castShadow>
        <boxGeometry args={[0.98, 1.58, 0.019]} />
        <meshStandardMaterial color="#62452d" />
      </mesh>
      <FacePlane which={which} light={light} />
    </group>
  )
}

const MAX_BACKS = 22
export function fanSize(amount: number) {
  const count = Math.min(MAX_BACKS, amount)
  const spacing = count < 3 ? 0.2 : Math.min(0.151, 0.88 / (count - 1))
  return { count, spacing, spread: Math.max(0, ((count - 1) * spacing) / 2) }
}

function Backs({ count, spacing }: ReturnType<typeof fanSize>) {
  const map = cardMap('back')
  const cards = useRef<InstancedMesh>(null!)
  useLayoutEffect(() => {
    // All backs share one plane and one draw call. Separate each sheet
    // along its *local* normal before tilting the entire fan.
    const matrix = new Matrix4()
    const depth = Math.min(0.011, 0.069 / Math.max(1, count - 1))
    for (let i = 0; i < count; i++) {
      const offset = i - (count - 1) / 2
      const x = offset * spacing
      matrix.makeRotationZ(-1.18 * x).setPosition(x, -0.26 * x * x, offset * depth)
      cards.current.setMatrixAt(i, matrix)
    }
    cards.current.instanceMatrix.needsUpdate = true
    cards.current.computeBoundingSphere()
  }, [count, spacing])
  return (
    <instancedMesh
      ref={cards}
      args={[undefined, undefined, MAX_BACKS]}
      count={count}
      position={[0, 0.313, 0.563]}
      rotation-x={-0.405}
      castShadow
    >
      <planeGeometry args={[0.346, 0.5536]} />
      <meshBasicMaterial map={map} side={DoubleSide} alphaTest={0.55} color="#e9cdaa" />
    </instancedMesh>
  )
}

export function Clutched(fan: ReturnType<typeof fanSize>) {
  return fan.count ? <Backs {...fan} /> : null
}

const stack = (() => {
  const s = new Solid()
  for (let i = 0; i < 10; i++) {
    s.box(
      i % 2 ? 0x886347 : 0x453126,
      [0, (i + 0.5) / 10, 0],
      [STACK_WIDTH, 0.1, STACK_WIDTH * 1.59],
      [0, (i % 3) * 0.003, 0],
    )
  }
  return s.geometry()
})()

export function TableCards({
  stock,
  pile,
  pulse,
  light,
  still,
}: {
  stock: number
  pile: InHand[]
  pulse: Pulse
  light: RefObject<TableLight | undefined>
  still: boolean
}) {
  const height = stockHeight(stock)
  const deck = useRef<Group>(null)
  const shadow = useRef<MeshBasicMaterial>(null)
  const stockInk = useMemo(() => new InkLight(), [])
  const pileInk = useMemo(() => new InkLight(), [])
  // Resolve the two lights before the ink shaders read them on this frame.
  useFrame(({ clock }, delta) => {
    const target = light.current
    stockInk.update(target?.focus === 'stock' ? 1 : target?.ready ? 0.235 : 0, delta, still)
    pileInk.update(target?.focus === 'pile' ? 1 : 0, delta, still)
    if (!deck.current || !shadow.current) return
    const t = ((clock.elapsedTime - pulse.shuffle) * 1000) / SHUFFLE_MS
    const returning = ((clock.elapsedTime - pulse.placed) * 1000) / RETURN_MS
    let lift = 0
    if (!still && t < 1) {
      lift = MathUtils.smoothstep(t, 0.04, 0.16) * (1 - MathUtils.smoothstep(t, 0.82, 0.95))
    } else if (!still && stock === 1 && returning < 1) {
      lift = 1 - MathUtils.smoothstep(returning, 0.8, 0.955)
    }
    // As the sheets lift, the pack thins and its contact shadow softens.
    // Both hand-offs happen underneath a solid flying card.
    // Avoid flattening the top print into the table's depth buffer.
    deck.current.visible = lift < 0.98
    deck.current.scale.y = Math.max(0.075, 1 - lift)
    shadow.current.opacity = 0.92 * (1 - lift)
  }, -1)
  const visible = pile.slice(-4)
  return (
    <>
      {stock > 0 && (
        <group position={[-STACK_X, 0, STACK_Z]} rotation-y={-0.067}>
          <group position={[-0.022 - height * 0.21, 0, 0.026]}>
            <Pool ref={shadow} size={[1.29, 1.87]} opacity={0.92} card />
          </group>
          <group ref={deck}>
            <mesh geometry={stack} scale-y={height} castShadow>
              <meshStandardMaterial vertexColors flatShading />
            </mesh>
            <Card3D position={[0, height + 0.01, 0]} which="back" light={stockInk} />
          </group>
        </group>
      )}
      <group position={[STACK_X, 0, STACK_Z]} rotation-y={-0.08}>
        {visible.length ? (
          <Pool size={[1.34, 1.91]} opacity={0.83} card />
        ) : (
          <mesh rotation-x={-Math.PI / 2} position-y={0.005}>
            <planeGeometry args={[STACK_WIDTH, STACK_WIDTH * 1.59]} />
            <meshBasicMaterial transparent opacity={0.24} color="#180f0c" />
          </mesh>
        )}
        {!visible.length && <PileMark light={pileInk} />}
        {visible.map((card, i) => (
          <Card3D
            key={i}
            which={card}
            position={[(i % 2) * 0.022, 0.018 + i * 0.021, (i % 2) * 0.035]}
            angle={[-0.04, 0.16, -0.19, 0.032][i]}
            light={i === visible.length - 1 ? pileInk : undefined}
          />
        ))}
      </group>
    </>
  )
}

export function StillLife({ wide }: { wide: boolean }) {
  return (
    <group position={[0, 0, wide ? -0.32 : -0.5]} scale={wide ? 0.88 : 0.68}>
      <Pool size={[4.1, 2.5]} opacity={0.72} />
      <Card3D which="back" position={[-0.989, 0.017, -0.12]} angle={0.49} />
      <Card3D which="moon" position={[-0.55, 0.04, -0.11]} angle={0.295} />
      <Card3D which="bomb" position={[-0.078, 0.066, -0.04]} angle={-0.095} />
      <Card3D which="defuse" position={[0.697, 0.084, 0.06]} angle={-0.233} />
      <Card3D which="back" position={[1.64, 0.025, -0.11]} angle={-0.68} />
    </group>
  )
}
