import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, type MeshBasicMaterial, type ShaderMaterial, type Texture } from 'three'

// The light belongs to a position on the table, not to a particular card.
// A critically damped response keeps both brightness and velocity continuous
// when the pointer reverses or a new sheet becomes the top of the pile.
export class InkLight {
  level = 0
  private velocity = 0

  update(target: number, delta: number, still: boolean) {
    if (still || delta > 0.5) {
      this.level = target
      this.velocity = 0
      return
    }
    if (this.level === target && !this.velocity) return
    const dt = Math.min(delta, 0.05)
    const speed = 20
    const offset = this.level - target
    const slope = this.velocity + speed * offset
    const decay = Math.exp(-speed * dt)
    this.level = target + (offset + slope * dt) * decay
    this.velocity = (this.velocity - speed * slope * dt) * decay
    if (Math.abs(this.level - target) + Math.abs(this.velocity) / speed < 0.0001) {
      this.level = target
      this.velocity = 0
    }
  }
}

// Use the print on the actual top sheet as the emission mask. Its perspective,
// motion and occlusion then match the paper even at grazing camera angles.
const fragment = `
  uniform sampler2D paper;
  uniform vec3 tint;
  uniform float glow;
  uniform bool back;
  varying vec2 coord;

  void main() {
    vec4 texel = texture2D(paper, coord);
    if (texel.a < .55) discard;
    vec3 color = texel.rgb * tint;
    vec2 p = (coord - .5) * vec2(1., 1.6);
    vec2 d = abs(p);
    vec3 mint = vec3(.34, .93, .78);
    if (back) {
      // The dark pupil stays open. Only the brass cuts and the paper
      // immediately around the eye pick up the reflected colour.
      float eye = 1. - smoothstep(.15, .26, d.y);
      float ink = smoothstep(.045, .52, texel.r);
      float bloom = exp(-10. * p.x * p.x - 40. * p.y * p.y);
      color += mint * glow * (ink * (.19 + .79 * eye) + .094 * bloom);
    } else {
      color += mint * glow * (.055 + .14 * texel.g);
    }
    // Broken, slanting reflections on opposite corners, no continuous rim.
    vec2 edge = vec2(.5, .8) - d;
    float glint = pow(max(0., .6 - p.x * p.y), 6.);
    float bevel = exp(-min(edge.x, edge.y) * 51.);
    color += mint * glow * glow * glint * (.22 * bevel + .022);
    gl_FragColor = vec4(color, 1.);
    #include <colorspace_fragment>
  }
`

type Props = { map: Texture; back: boolean; light: InkLight }

const brass = new Color('#ddb982')
const mint = new Color('#beffed')

export function PileMark({ light }: { light: InkLight }) {
  const ref = useRef<MeshBasicMaterial>(null!)
  useFrame(() => {
    ref.current.color.lerpColors(brass, mint, light.level)
    ref.current.opacity = 0.36 + light.level * 0.55
  })
  return (
    <mesh position-y={0.012} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
      <ringGeometry args={[0.13, 0.148, 4, 1, Math.PI / 4]} />
      <meshBasicMaterial ref={ref} transparent />
    </mesh>
  )
}

export function CardInk({ map, back, light }: Props) {
  const ref = useRef<ShaderMaterial>(null!)
  const uniforms = useMemo(
    () => ({
      paper: { value: map },
      tint: { value: new Color('#f1d9b5') },
      back: { value: back },
      glow: { value: 0 },
    }),
    [map, back],
  )
  useFrame(() => {
    ref.current.uniforms.glow.value = light.level
  })
  return (
    <shaderMaterial
      ref={ref}
      uniforms={uniforms}
      toneMapped={false}
      vertexShader={`
        varying vec2 coord;
        void main() {
          coord = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `}
      fragmentShader={fragment}
    />
  )
}
