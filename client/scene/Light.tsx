import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, DataTexture, LinearFilter, type Group, type SpotLight } from 'three'
import { model } from './models'
import type { CameraPlan } from './layout'
import type { Pulse } from './motion'

const soft = (() => {
  const size = 128,
    pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const r = Math.hypot(((i % size) + 0.5) / size - 0.5, (Math.floor(i / size) + 0.5) / size - 0.5) * 2
    pixels.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - r * r) ** 3)], i * 4)
  }
  const tex = new DataTexture(pixels, size, size)
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
})()

export function Glow({ size, color, opacity }: { size: number; color: string; opacity: number }) {
  return (
    <sprite scale={[size, size, 1]}>
      <spriteMaterial
        map={soft}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        opacity={opacity}
        color={color}
      />
    </sprite>
  )
}
export function Pool({ size, opacity }: { size: [number, number]; opacity: number }) {
  return (
    <mesh position-y={0.004} rotation-x={-Math.PI / 2}>
      <planeGeometry args={size} />
      <meshBasicMaterial map={soft} transparent depthWrite={false} color="#180911" opacity={opacity} />
    </mesh>
  )
}

function Dust({ still }: { still: boolean }) {
  const ref = useRef<Group>(null!)
  const points = useMemo(() => {
    const coords = new Float32Array(168 * 3)
    for (let i = 0; i < 168; i++) {
      const angle = i * 2.39996
      const radius = 0.25 + (1.91 * ((i * 47) % 169)) / 169
      coords.set(
        [radius * Math.cos(angle), 0.03 + (((i * 69) % 173) / 173) * 2.78, Math.sin(angle) * radius],
        i * 3,
      )
    }
    return coords
  }, [])
  useFrame(({ clock }) => {
    if (still) return
    const t = clock.elapsedTime
    ref.current.rotation.y = t * 0.037
    ref.current.position.y = 0.064 * Math.sin(t * 0.528)
    ref.current.rotation.x = 0.04 * Math.sin(t * 0.41)
  })
  return (
    <group ref={ref}>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[points, 3]} />
        </bufferGeometry>
        <pointsMaterial
          transparent
          size={0.014}
          color="#ffc076"
          map={soft}
          opacity={0.57}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </points>
    </group>
  )
}

export function Lighting({ plan, pulse, still }: { plan: CameraPlan; pulse: Pulse; still: boolean }) {
  const rig = useRef<Group>(null!),
    shine = useRef<SpotLight>(null!)
  const energy = plan.lamp ** 1.89 * (plan.hero ? 8.35 : 7.25)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const impact = pulse.impact(t)
    const idle = still ? 0 : Math.sin(t * 1.33) * 0.0095
    rig.current.rotation.z = idle + impact * Math.sin(t * 9) * 0.062
    const flicker = still ? 0 : Math.cos(t * 15) * 0.009 + Math.sin(t * 2.91) * 0.03
    shine.current.intensity = energy * (1 + flicker + impact * 1.36)
  })
  return (
    <>
      <hemisphereLight args={['#b9b9ff', '#a3442e', 0.34]} />
      <group position-y={plan.lamp + 0.72} ref={rig}>
        <group position-y={-0.72}>
          <group scale={plan.hero ? [0.91, 0.718, 0.91] : [1, 0.84, 1]}>
            <mesh geometry={model.shell}>
              <meshStandardMaterial flatShading vertexColors metalness={0.26} roughness={0.61} />
            </mesh>
            <mesh geometry={model.bulb}>
              <meshBasicMaterial vertexColors />
            </mesh>
          </group>
          <group position={[0, -0.098, 0.096]}>
            <Glow color="#ff992b" size={1.79} opacity={0.21} />
            <Glow color="#ffca53" size={0.73} opacity={0.57} />
            <Glow color="#ffee92" size={0.36} opacity={0.5} />
          </group>
          <spotLight
            ref={shine}
            position={[0, -0.203, 0]}
            color="#ffd394"
            intensity={energy}
            angle={0.862}
            penumbra={0.93}
            decay={1.89}
            distance={7.65}
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0003}
            shadow-normalBias={0.012}
            shadow-camera-near={0.2}
            shadow-camera-far={6}
          />
          <pointLight position={[0.13, -0.1, 0.17]} color="#ffcc81" intensity={5.8} distance={4.3} />
          <mesh position-y={-plan.lamp * 0.5} renderOrder={1}>
            <cylinderGeometry args={[0.315, 2.3, plan.lamp, 32, 1, true]} />
            <shaderMaterial
              transparent
              depthWrite={false}
              blending={AdditiveBlending}
              vertexShader={`varying vec2 coord;
            void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
              fragmentShader={`varying vec2 coord;
            void main(){
              float cone=pow(abs(cos(coord.x*6.28318)),2.4);
              float strength=cone*smoothstep(0.,.68,coord.y)*(.037+pow(coord.y,3.)*.08);
              gl_FragColor=vec4(1.,.61,.22,strength);
            }`}
            />
          </mesh>
        </group>
      </group>
      <pointLight color="#ffbf6e" intensity={8} distance={4.3} position={[-1.25, 4.24, 0.77]} />
      <pointLight color="#afbdff" intensity={18} distance={5} position={[2.5, 3.65, -0.87]} />
      <pointLight color="#ffa45f" intensity={34} distance={4.6} position={[-1.65, 2.7, -3.14]} />
      <pointLight color="#9f9fff" intensity={23} distance={4} position={[1.49, 2.4, -3.26]} />
      <Dust still={still} />
    </>
  )
}
