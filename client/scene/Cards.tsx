import { Suspense, useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import { SRGBColorSpace, TextureLoader } from 'three'
import { faceUrl } from '../art'
import type { Face, InHand } from '../../shared/cards'
import { STACK_WIDTH, STACK_X, STACK_Z } from './layout'
import { Solid, type Point } from './solid'
import { Pool } from './Light'

function FacePlane({ which }: { which: Face }) {
  const map = useLoader(TextureLoader, faceUrl(which))
  useMemo(() => {
    map.colorSpace = SRGBColorSpace
    map.anisotropy = 4
  }, [map])
  return (
    <mesh position-z={0.011}>
      <planeGeometry args={[1, 1.6]} />
      <meshBasicMaterial map={map} alphaTest={0.55} color="#fff0d1" toneMapped={false} />
    </mesh>
  )
}

function Card3D({
  which,
  position,
  angle = 0,
  width = STACK_WIDTH,
  tilt = -Math.PI / 2,
}: {
  which: Face
  position: Point
  angle?: number
  width?: number
  tilt?: number
}) {
  return (
    <group position={position} rotation={[tilt, 0, angle]} scale={width}>
      <mesh castShadow>
        <boxGeometry args={[0.98, 1.58, 0.019]} />
        <meshStandardMaterial color="#62452d" />
      </mesh>
      <Suspense fallback={null}>
        <FacePlane which={which} />
      </Suspense>
    </group>
  )
}

export function Clutched({ amount }: { amount: number }) {
  const count = Math.min(22, amount)
  const spacing = count < 3 ? 0.2 : Math.min(0.151, 0.88 / Math.max(1, count - 1))
  return (
    <>
      {Array.from({ length: count }, (_, i) => {
        const dx = (i - (count - 1) / 2) * spacing
        return (
          <Card3D
            key={i}
            which="back"
            width={0.346}
            position={[dx, 0.313 - 0.26 * dx * dx, 0.57 + 0.013 * i - 0.006 * count]}
            tilt={-0.405}
            angle={-1.18 * dx}
          />
        )
      })}
    </>
  )
}

const stack = (() => {
  const s = new Solid()
  for (let i = 0; i < 10; i++) {
    s.box(
      i % 2 ? 0xe4ad68 : 0x533525,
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
  shuffle,
}: {
  stock: number
  pile: InHand[]
  shuffle: boolean
}) {
  const height = Math.min(0.181, 0.018 + stock * 0.00333)
  const visible = pile.slice(-4)
  return (
    <>
      {stock > 0 && !shuffle && (
        <group position={[-STACK_X, 0, STACK_Z]} rotation-y={-0.067}>
          <Pool size={[1.58, 2.13]} opacity={0.85} />
          <mesh geometry={stack} scale-y={height} castShadow>
            <meshStandardMaterial vertexColors flatShading />
          </mesh>
          <Card3D position={[0, height + 0.01, 0]} which="back" />
        </group>
      )}
      <group position={[STACK_X, 0, STACK_Z]} rotation-y={-0.08}>
        {visible.length ? (
          <Pool size={[1.41, 2]} opacity={0.8} />
        ) : (
          <mesh rotation-x={-Math.PI / 2} position-y={0.005}>
            <planeGeometry args={[STACK_WIDTH, STACK_WIDTH * 1.59]} />
            <meshBasicMaterial transparent opacity={0.25} color="#381b12" />
          </mesh>
        )}
        {!visible.length && (
          <mesh position-y={0.012} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
            <ringGeometry args={[0.13, 0.148, 4, 1, Math.PI / 4]} />
            <meshBasicMaterial color="#f9cb82" transparent opacity={0.56} />
          </mesh>
        )}
        {visible.map((card, i) => (
          <Card3D
            key={i}
            which={card}
            position={[(i % 2) * 0.022, 0.018 + i * 0.021, (i % 2) * 0.035]}
            angle={[-0.04, 0.16, -0.19, 0.032][i]}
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
