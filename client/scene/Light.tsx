import { useMemo, useRef, type Ref } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  DataTexture,
  LinearFilter,
  Object3D,
  type Group,
  type MeshBasicMaterial,
  type SpotLight,
  type ShaderMaterial,
} from 'three'
import { SHUFFLE_MS } from '../game/timing'
import { model } from './models'
import type { CameraPlan } from './layout'
import type { Pulse } from './motion'

const shadowSize = matchMedia('(pointer: coarse)').matches ? 512 : 1024

function feather(card: boolean) {
  const size = 128,
    pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const x = Math.abs((((i % size) + 0.5) * 2) / size - 1)
    const y = Math.abs(((Math.floor(i / size) + 0.5) * 2) / size - 1)
    // Under a stack the umbra has the shape of the bottom card. Start
    // feathering a little inside its footprint, especially at the corners.
    const r = card
      ? Math.hypot(Math.max(0, x - 0.53) / 0.47, Math.max(0, y - 0.62) / 0.38)
      : Math.hypot(x, y)
    pixels.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - r * r) ** 3)], i * 4)
  }
  const tex = new DataTexture(pixels, size, size)
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}
const soft = feather(false)
const contact = feather(true)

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
export function Pool({
  size,
  opacity,
  card,
  ref,
}: {
  size: [number, number]
  opacity: number
  card?: boolean
  ref?: Ref<MeshBasicMaterial>
}) {
  return (
    <mesh position-y={0.004} rotation-x={-Math.PI / 2}>
      <planeGeometry args={size} />
      <meshBasicMaterial
        ref={ref}
        map={card ? contact : soft}
        transparent
        depthWrite={false}
        color="#090605"
        opacity={opacity}
      />
    </mesh>
  )
}

function Dust({ still, pulse }: { still: boolean; pulse: Pulse }) {
  const ref = useRef<ShaderMaterial>(null!)
  const points = useMemo(() => {
    const count = 68
    const coords = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const angle = i * 2.39996
      const height = ((i * 19) % count) / count
      const radius = (0.12 + ((i * 29) % count) / count) * (1.24 - height * 0.84)
      coords.set([radius * Math.cos(angle), 0.18 + height * 2.32, Math.sin(angle) * radius], i * 3)
    }
    return coords
  }, [])
  useFrame(({ clock, gl }) => {
    const uniforms = ref.current.uniforms
    uniforms.time.value = still ? 0 : clock.elapsedTime
    uniforms.dpr.value = gl.getPixelRatio()
    uniforms.lift.value = pulse.amount(clock.elapsedTime, SHUFFLE_MS / 1000, pulse.shuffle)
  })
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[points, 3]} />
      </bufferGeometry>
      <shaderMaterial
        ref={ref}
        uniforms={{ time: { value: 0 }, lift: { value: 0 }, dpr: { value: 1 } }}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        vertexShader={`
          uniform float time, dpr, lift;
          varying float alpha;
          void main() {
            float seed = float(gl_VertexID) * 2.39996;
            float drift = time * (.23 + .09 * cos(seed)) + seed;
            vec3 pos = position + vec3(.105 * sin(drift), .086 * cos(drift * 1.3), .08 * cos(drift));
            // A shuffle stirs only the dust hanging just above the table.
            float gust = lift * (1. - smoothstep(.28, 1.45, pos.y));
            pos.xz += vec2(-pos.z, pos.x) * (.37 * gust);
            pos.y += .29 * gust;
            vec4 world = modelViewMatrix * vec4(pos, 1.);
            float glint = .5 + .5 * sin(drift * 3. + seed);
            float beam = 1. - smoothstep(.55, 1.5, length(pos.xz) + .28 * pos.y);
            alpha = (.065 + .17 * glint + .23 * gust) * beam;
            gl_PointSize = dpr * clamp((1.9 + .6 * sin(seed) + gust) * 5.6 / -world.z, 1.1, 3.15);
            gl_Position = projectionMatrix * world;
          }`}
        fragmentShader={`
          varying float alpha;
          void main() {
            vec2 p = abs(gl_PointCoord - .5);
            float fleck = 1. - smoothstep(.04, .62, p.x + p.y);
            gl_FragColor = vec4(1., .64, .30, alpha * fleck);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`}
      />
    </points>
  )
}

// One shadow-casting bulb. The shaft, particles and lamp all swing from
// the same suspension so the pool follows the direction of the shade.
export function Lighting({ plan, pulse, still }: { plan: CameraPlan; pulse: Pulse; still: boolean }) {
  const rig = useRef<Group>(null!),
    shine = useRef<SpotLight>(null!)
  const cone = useRef<ShaderMaterial>(null!)
  const target = useMemo(() => new Object3D(), [])
  const energy = plan.lamp ** 2 * (plan.hero ? 6.87 : 6.15)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const impact = pulse.impact(t)
    const idle = still ? 0 : Math.sin(t * 1.12) * 0.019 + Math.cos(t * 0.49) * 0.007
    rig.current.rotation.z = idle + pulse.recoil(t, 9) * 0.075
    // Reserve distinct changes in exposure for an actual danger or impact.
    const flicker = still ? 0 : Math.sin(t * 1.77) * 0.012 + Math.sin(t * 0.59 + 1.5) * 0.009
    const dip = pulse.amount(t, 1.94, pulse.danger) * 0.46
    const power = 1 + flicker + impact * 1.41 - dip
    shine.current.intensity = energy * power
    cone.current.uniforms.power.value = power
  })
  return (
    <>
      <hemisphereLight args={['#94adae', '#463328', 0.31]} />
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
            <Glow color="#ef7f30" size={1.96} opacity={0.108} />
            <Glow color="#ff963e" size={0.96} opacity={0.284} />
            <Glow color="#ffd17a" size={0.44} opacity={0.51} />
          </group>
          <primitive object={target} position-y={-plan.lamp} />
          <spotLight
            ref={shine}
            target={target}
            position={[0, -0.148, 0]}
            color="#ffc481"
            intensity={energy}
            angle={0.573}
            penumbra={0.89}
            decay={2}
            distance={8.6}
            castShadow
            shadow-mapSize={[shadowSize, shadowSize]}
            shadow-bias={-0.0003}
            shadow-normalBias={0.012}
            shadow-camera-near={0.2}
            shadow-camera-far={6}
          />
          <pointLight position={[0, -0.13, 0.12]} color="#ffb45e" intensity={1.73} distance={3.1} />
          <mesh position-y={-plan.lamp * 0.5} renderOrder={1}>
            <cylinderGeometry args={[0.326, 1.607, plan.lamp, 40, 1, true]} />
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
                float light=cone*smoothstep(0.,.74,coord.y)*(.015+pow(coord.y,5.)*.123);
                gl_FragColor=vec4(1.,.62,.27,light*power*1.1);
              }`}
            />
          </mesh>
          <group position-y={-plan.lamp}>
            <Dust still={still} pulse={pulse} />
          </group>
        </group>
      </group>
      <pointLight color="#a6c5c4" intensity={22} distance={4.68} position={[-2.136, 4.33, 0.136]} />
      <pointLight color="#cad5cb" intensity={15} distance={3.18} position={[-1.53, 2.71, -2.68]} />
      <pointLight color="#a3c7d0" intensity={53} distance={3.68} position={[1.246, 2.604, -2.982]} />
    </>
  )
}
