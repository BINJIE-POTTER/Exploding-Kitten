import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  DataTexture,
  LinearFilter,
  Object3D,
  type Group,
  type SpotLight,
  type ShaderMaterial,
} from 'three'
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
      <meshBasicMaterial map={soft} transparent depthWrite={false} color="#06090b" opacity={opacity} />
    </mesh>
  )
}

function Dust({ still }: { still: boolean }) {
  const ref = useRef<Group>(null!)
  const points = useMemo(() => {
    const coords = new Float32Array(210 * 3)
    for (let i = 0; i < 210; i++) {
      const angle = i * 2.39996
      const height = ((i * 69) % 211) / 211
      const radius = (0.13 + ((i * 47) % 223) / 223) * (2.06 - height * 1.43)
      coords.set([radius * Math.cos(angle), 0.041 + height * 2.65, Math.sin(angle) * radius], i * 3)
    }
    return coords
  }, [])
  useFrame(({ clock }) => {
    if (still) return
    const t = clock.elapsedTime
    ref.current.rotation.y = t * 0.047
    ref.current.position.y = 0.065 * Math.sin(t * 0.441)
    ref.current.rotation.x = 0.029 * Math.sin(t * 0.53)
  })
  return (
    <group ref={ref}>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[points, 3]} />
        </bufferGeometry>
        <pointsMaterial
          transparent
          size={0.018}
          color="#ffe5ac"
          map={soft}
          opacity={0.44}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </points>
    </group>
  )
}

// One shadow-casting bulb. The shaft, particles and lamp all swing from
// the same suspension so the pool follows the direction of the shade.
export function Lighting({ plan, pulse, still }: { plan: CameraPlan; pulse: Pulse; still: boolean }) {
  const rig = useRef<Group>(null!),
    shine = useRef<SpotLight>(null!)
  const cone = useRef<ShaderMaterial>(null!)
  const target = useMemo(() => new Object3D(), [])
  const energy = plan.lamp ** 2 * (plan.hero ? 7.28 : 6.95)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const impact = pulse.impact(t)
    const idle = still ? 0 : Math.sin(t * 1.12) * 0.019 + Math.cos(t * 0.49) * 0.007
    rig.current.rotation.z = idle + impact * Math.sin(t * 9) * 0.075
    const shiver = Math.max(0, Math.cos(t * 0.446 + 1.5)) ** 54
    const flicker = still ? 0 : Math.sin(t * 2.9) * 0.022 - shiver * (0.07 + Math.sin(t * 22) * 0.055)
    const dip = pulse.cue?.kind === 'danger' ? pulse.amount(t, 1.94) * 0.46 : 0
    const power = 1 + flicker + impact * 1.41 - dip
    shine.current.intensity = energy * power
    cone.current.uniforms.power.value = power
  })
  return (
    <>
      <hemisphereLight args={['#a5cedf', '#524134', 0.48]} />
      <group position-y={plan.lamp + 1.24} ref={rig}>
        <group position-y={-1.24}>
          <group scale={plan.hero ? [0.92, 0.765, 0.92] : [1, 0.788, 1]}>
            <mesh geometry={model.shell}>
              <meshStandardMaterial flatShading vertexColors metalness={0.37} roughness={0.652} />
            </mesh>
            <mesh geometry={model.bulb}>
              <meshBasicMaterial vertexColors />
            </mesh>
          </group>
          <group position={[0, -0.111, 0.112]}>
            <Glow color="#ffb95e" size={2.15} opacity={0.096} />
            <Glow color="#ffbd5d" size={0.964} opacity={0.28} />
            <Glow color="#ffe6a7" size={0.491} opacity={0.58} />
          </group>
          <primitive object={target} position-y={-plan.lamp} />
          <spotLight
            ref={shine}
            target={target}
            position={[0, -0.148, 0]}
            color="#ffe1ab"
            intensity={energy}
            angle={0.717}
            penumbra={0.934}
            decay={2}
            distance={8.6}
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0003}
            shadow-normalBias={0.012}
            shadow-camera-near={0.2}
            shadow-camera-far={6}
          />
          <pointLight position={[0, -0.13, 0.12]} color="#ffd391" intensity={1.96} distance={3.23} />
          <mesh position-y={-plan.lamp * 0.5} renderOrder={1}>
            <cylinderGeometry args={[0.383, 2.021, plan.lamp, 40, 1, true]} />
            <shaderMaterial
              ref={cone}
              uniforms={{ power: { value: 1 } }}
              transparent
              depthWrite={false}
              blending={AdditiveBlending}
              vertexShader={`varying vec2 coord;
              void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
              fragmentShader={`varying vec2 coord;
              uniform float power;
              void main(){
                float f=abs(cos(coord.x*6.28318));
                float ray=.78 + .15*cos(coord.x*49.) + .07*sin(coord.x*126.);
                float cone=pow(f,1.32)*ray;
                float light=cone*smoothstep(0.,.69,coord.y)*(.025+pow(coord.y,6.)*.172);
                gl_FragColor=vec4(1.,.776,.434,light*power);
              }`}
            />
          </mesh>
          <group position-y={-plan.lamp}>
            <Dust still={still} />
          </group>
        </group>
      </group>
      <pointLight color="#b5dce9" intensity={32} distance={4.68} position={[-2.136, 4.33, 0.136]} />
      <pointLight color="#d2e6ee" intensity={20} distance={3.18} position={[-1.53, 2.71, -2.68]} />
      <pointLight color="#abdafa" intensity={74} distance={3.68} position={[1.246, 2.604, -2.982]} />
    </>
  )
}
