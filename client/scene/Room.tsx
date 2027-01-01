import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DataTexture, LinearFilter, RedFormat, RepeatWrapping, type ShaderMaterial } from 'three'
import { catDepth, type CameraPlan } from './layout'
import { Solid } from './solid'

// The far wall is lit through high, off-axis slats. A tiny tiled noise field
// gives it depth without a screen-sized blur or a volumetric render pass.
const field = (() => {
  const n = 128
  const bytes = new Uint8Array(n * n)
  let seed = 2181
  for (let i = 0; i < bytes.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223
    bytes[i] = seed >>> 24
  }
  const texture = new DataTexture(bytes, n, n, RedFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.minFilter = texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
})()

const wall = `
  uniform sampler2D field;
  uniform float drift;
  varying vec2 wallPoint;
  float fog(vec2 p) {
    return texture2D(field, p / 128.).r - .5;
  }
  float gap(float x, float centre, float halfWidth, float blur) {
    return 1. - smoothstep(halfWidth,halfWidth + blur,abs(x-centre));
  }
  void main(){
    vec2 p = wallPoint;
    vec2 air = p + vec2(drift,drift*.27);
    float cloud = fog(air*1.2) + .48*fog(air*3.6-drift) + .22*fog(air*10.);
    float shaft = p.x - .39*p.y;
    float light = gap(shaft,1.42,.19,.55) + .55*gap(shaft,2.35,.065,.32)
                + .26*gap(shaft,-1.23,.26,.83);
    float ribs = .34*gap(p.x + p.y*.081,-2.44,.31,.25)
               + .29*gap(p.x - p.y*.047,2.91,.34,.21)
               + .45*gap(p.x + p.y*.06,-4.27,.41,.32);
    float beam = .54*gap(p.y-p.x*.09,-1.78,.24,.18);
    float falloff = exp(-.067*p.x*p.x-.069*(p.y-.6)*(p.y-.6));
    float mist = falloff * (1.-ribs) * (1.-beam) * (.82+.35*cloud);
    mist *= smoothstep(-3.9,-.46,p.y);
    vec3 rgb = vec3(.012,.018,.020) + mist * vec3(.105,.164,.174);
    rgb += vec3(.134,.167,.158)*light*falloff*(.68+.44*cloud)*smoothstep(-2.7,2.6,p.y);
    gl_FragColor = vec4(rgb,1.);
  }
`

// Foreground uprights and slack cables are real geometry. Their parallax
// changes with the camera, independently of the distant haze.
const frame = (() => {
  const ribs = new Solid()
  for (const s of [-1, 1]) {
    const x = s * (s > 0 ? 2.67 : 2.87)
    ribs.box(0x0a141a, [x, 0, -4.61], [0.624, 14, 0.63], [0, 0, -s * 0.069])
    ribs.box(0x14242b, [x - 0.316 * s, 0, -4.48], [0.021, 14, 0.24], [0, 0, -s * 0.069])
    ribs.box(0x080f13, [x * 1.32, 1, -3.12], [0.388, 13, 0.53], [0, 0, -s * 0.207])
  }
  ribs.tube(
    0x0d1b20,
    [
      [-3.16, 2.37, -4.17],
      [-2.78, 1.59, -4.186],
      [-2.421, 1.238, -4.202],
      [-2.145, 1.18, -4.232],
      [-1.964, 1.31, -4.284],
      [-1.817, 1.82, -4.31],
      [-1.667, 3.24, -4.38],
      [-1.59, 6.78, -4.4],
    ].map(([x, y, z]) => [x, y, z, 0.021]),
  )
  ribs.tube(0x0d191f, [
    [3.34, 0.931, -4.61, 0.039],
    [2.502, 1.286, -4.67, 0.039],
    [2.09, 1.723, -4.77, 0.039],
    [1.837, 2.58, -4.82, 0.039],
    [1.714, 5.1, -4.88, 0.036],
  ])
  return ribs.geometry()
})()

const wallZ = -7
export function Room({ plan, still }: { plan: CameraPlan; still: boolean }) {
  const material = useRef<ShaderMaterial>(null!)
  const uniforms = useRef({ field: { value: field }, drift: { value: 0 } })
  const faceY = plan.cat * 1.29
  const centreAt = (z: number) => plan.y + ((faceY - plan.y) * (plan.z - z)) / (plan.z - catDepth(plan))
  useFrame(({ clock }) => {
    material.current.uniforms.drift.value = still ? 0 : clock.elapsedTime * 0.025
  })
  return (
    <>
      <mesh position={[0, centreAt(wallZ), wallZ]}>
        <planeGeometry args={[42, 32]} />
        <shaderMaterial
          ref={material}
          uniforms={uniforms.current}
          vertexShader={`
          varying vec2 wallPoint;
          void main() {
            wallPoint = position.xy;
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          }
        `}
          fragmentShader={wall}
        />
      </mesh>
      <mesh geometry={frame} position-y={centreAt(-4.6)}>
        <meshBasicMaterial vertexColors />
      </mesh>
    </>
  )
}
