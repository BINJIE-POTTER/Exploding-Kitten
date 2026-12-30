import { TorusGeometry } from 'three'
import { Solid, type Point } from './solid'
const fur = 0x252435,
  soot = 0x13121e,
  edge = 0x413248,
  bronze = 0x996136,
  gold = 0xf5b867

// The blinking lids and the baked eye housings share a surface and an axis.
export function eyeSocket(side: number) {
  return {
    center: [side * 0.312, side > 0 ? 0.064 : 0.038, 0.607] as Point,
    radius: side > 0 ? 0.179 : 0.164,
    angle: side * 0.24,
  }
}

function skull() {
  const head = new Solid(),
    details = new Solid()
  head.poly(0x211f2e, [0, 0.05, -0.035], [0.91, 0.69, 0.62], [0, 0.34, 0.04])
  const ridge: Point = [0, -0.043, 0.638]
  for (const s of [-1, 1]) {
    const pt = (x: number, y: number, z: number): Point => [s * x, y, z]
    const ring: Point[] = [
      pt(0, 0.527, 0.411),
      pt(0.409, 0.47, 0.435),
      pt(0.726, 0.176, 0.389),
      pt(0.797, -0.041, 0.326),
      pt(0.537, -0.303, 0.412),
      pt(0.218, -0.452, 0.452),
      pt(0, -0.47, 0.439),
    ]
    const colors = [0x282637, 0x222035, 0x191721, 0x29202b, 0x191620, 0x221c25]
    for (let j = 0; j < ring.length - 1; j++) head.face(colors[j], ridge, ring[j], ring[j + 1])
    const { center, radius, angle } = eyeSocket(s)
    const behind = (depth: number): Point => [
      center[0] - Math.sin(angle) * depth,
      center[1],
      center[2] - Math.cos(angle) * depth,
    ]
    head.rod(0x1b1821, behind(0.231), behind(0.012), radius * 1.18, radius * 1.042, 10)
    // Folded ears with a deep wine inner plane and a sharp outer edge.
    const tip = pt(0.859, s < 0 ? 0.828 : 0.866, 0.086),
      outer = pt(0.751, 0.078, 0.333),
      inner = pt(0.196, 0.389, 0.392)
    const rear = pt(0.518, 0.27, -0.331),
      fold = pt(0.602, 0.318, 0.483)
    head.face(fur, tip, inner, fold)
    head.face(soot, tip, fold, outer)
    head.face(0x44304d, tip, outer, rear)
    head.face(0x523d53, tip, rear, inner)
    head.face(0x853e43, pt(0.806, 0.723, 0.184), pt(0.606, 0.312, 0.492), pt(0.344, 0.422, 0.442))
    head.face(0x572e3e, pt(0.806, 0.723, 0.185), pt(0.692, 0.234, 0.417), pt(0.606, 0.312, 0.493))
    head.face(edge, pt(0.842, -0.075, 0.266), ring[2], ring[4])
    head.face(0x292337, pt(0.781, -0.239, 0.218), ring[3], pt(0.464, -0.352, 0.329))
    head.face(soot, pt(0.781, -0.239, 0.218), pt(0.464, -0.352, 0.329), pt(0.569, 0.051, -0.22))
    for (let k = 0; k < 2; k++) {
      const start = pt(0.514, -0.103 - 0.044 * k, 0.51)
      head.face(
        0x836768,
        start,
        pt(0.887 + k * 0.05, -0.104 - 0.085 * k, 0.525),
        pt(0.492, -0.113 - 0.046 * k, 0.521),
      )
    }
  }
  // A sharply tapered grin on a curved muzzle.
  const lip = (x: number, d = 0): Point => [x, -0.25 + 0.463 * x * x + d, 0.639 - 0.212 * Math.abs(x)]
  const cheek = (x: number, upper: boolean): Point => [
    x,
    -0.25 + 0.463 * x * x + (upper ? 0.139 : -0.185),
    (upper ? 0.604 : 0.436) - 0.31 * Math.abs(x),
  ]
  const teeth = 13
  for (let i = 0; i < teeth; i++) {
    const x = -0.515 + i * (1.03 / teeth),
      w = 1.03 / teeth
    head.face(0x0f0b12, lip(x, 0.024), lip(x + w, 0.024), lip(x + w, -0.085), lip(x, -0.085))
    head.face(0x231e29, cheek(x, true), cheek(x + w, true), lip(x + w, 0.024), lip(x, 0.024))
    head.face(0x18141e, lip(x, -0.085), lip(x + w, -0.085), cheek(x + w, false), cheek(x, false))
    if (i === 0 || i === teeth - 1) {
      const end = i === 0 ? x : x + w
      head.face(soot, cheek(end, true), lip(end, 0.024), lip(end, -0.085), cheek(end, false))
    }
    const fang = i === 2 || i === 10
    const point: Point = lip(x + 0.49 * w, -(fang ? 0.107 : 0.063) * (1 - 0.79 * Math.abs(x)))
    const enamel = (q: Point): Point => [q[0], q[1], q[2] + 0.006]
    details.face(
      i % 3 === 1 ? 0xffd58e : 0xffedc7,
      enamel(lip(x + 0.002)),
      enamel(lip(x + w - 0.002)),
      enamel(point),
    )
  }
  head.face(0x96524b, [-0.065, -0.079, 0.658], [0.065, -0.079, 0.658], [0, -0.143, 0.657])
  head.face(0xd98c68, [-0.065, -0.079, 0.659], [0.042, -0.079, 0.659], [0, -0.102, 0.67])
  for (const s of [-1, 1]) {
    head.face(0x432532, [s * 0.065, -0.079, 0.658], [0, -0.143, 0.657], [0, -0.106, 0.535])
    head.face(bronze, [0, 0.426, 0.52], [s * 0.044, 0.348, 0.561], [0, 0.348, 0.405])
    head.face(bronze, [s * 0.044, 0.348, 0.561], [0, 0.294, 0.578], [0, 0.348, 0.405])
  }
  head.face(0x96524b, [-0.065, -0.079, 0.658], [0.065, -0.079, 0.658], [0, -0.106, 0.535])
  // Forehead brass inlay and a single pierced ear.
  head.face(gold, [0, 0.426, 0.52], [0.044, 0.348, 0.561], [0, 0.294, 0.578], [-0.044, 0.348, 0.561])
  head.shape(new TorusGeometry(0.068, 0.012, 5, 12), gold, [0.752, 0.226, 0.413])
  head.poly(bronze, [0.752, 0.129, 0.424], [0.03, 0.054, 0.028])
  return { head: head.geometry(), details: details.geometry() }
}

function body() {
  const torso = new Solid()
  torso.poly(fur, [0, 0.236, -0.24], [0.72, 0.934, 0.472])
  torso.rod(soot, [0, 0.416, -0.209], [0, 1.257, 0.16], 0.31, 0.17)
  torso.rod(0x773128, [0, 0.535, -0.084], [0, 0.74, 0.018], 0.354, 0.311, 9)
  torso.poly(gold, [0, 0.609, 0.324], [0.075, 0.093, 0.039])
  for (const s of [-1, 1]) {
    const shoulder: Point = [s * 0.42, 0.632, -0.088],
      elbow: Point = [s * 1.063, 0.132, 0.392],
      wrist: Point = [s * 0.45, 0.112, 0.576]
    torso.rod(fur, shoulder, elbow, 0.187, 0.126, 5)
    torso.rod(0x2d2634, elbow, wrist, 0.131, 0.096, 5)
    torso.poly(0x312938, wrist, [0.221, 0.157, 0.169], [0, 0, -s * 0.1])
    for (let i = 0; i < 3; i++) {
      const toe: Point = [s * (0.422 + i * 0.018), 0.205 - 0.046 * i, 0.691]
      torso.rod(0x463244, [s * 0.562, 0.171 - i * 0.033, 0.557], toe, 0.053, 0.045, 5)
      torso.rod(0x7b584c, toe, [s * (0.282 + 0.026 * i), 0.166 - i * 0.034, 0.733], 0.033, 0.007, 4)
    }
  }
  return torso.geometry()
}

function wood() {
  const top = new Solid()
  top.cylinder(0x422531, -0.145, 2.475, 2.366, 0.261, 16)
  top.cylinder(0x855034, -0.198, 2.452, 2.432, 0.044, 16)
  top.cylinder(0x784238, -0.083, 2.512, 2.463, 0.103, 16)
  top.cylinder(0xc58148, -0.057, 2.52, 2.515, 0.023, 16)
  top.cylinder(0xb26a3b, -0.02, 2.5, 2.512, 0.039, 16)
  top.cylinder(0x714936, -0.007, 2.435, 2.435, 0.014, 16)
  return top.geometry()
}

function lamp() {
  const shell = new Solid(),
    bulb = new Solid()
  shell.cylinder(0x61402c, 0.891, 0.011, 0.011, 1.65, 8)
  shell.cylinder(0x563327, 0.311, 0.059, 0.075, 0.162, 10)
  shell.cylinder(bronze, 0.354, 0.069, 0.073, 0.044, 10)
  shell.cylinder(0x83552e, 0.141, 0.106, 0.443, 0.223, 12)
  shell.cylinder(0x52362e, 0.037, 0.446, 0.469, 0.06, 12)
  shell.cylinder(0xcd8845, 0.011, 0.475, 0.475, 0.018, 12)
  shell.cylinder(0x8b5530, 0.22, 0.198, 0.226, 0.029, 12)
  bulb.cylinder(0xffb443, -0.005, 0.472, 0.463, 0.017, 12)
  bulb.cylinder(0xffce74, -0.016, 0.382, 0.374, 0.013, 12)
  bulb.poly(0xffdf86, [0, -0.078, 0], [0.123, 0.177, 0.13])
  bulb.poly(0xffffd8, [0, -0.092, 0.054], [0.093, 0.125, 0.091])
  return { shell: shell.geometry(), bulb: bulb.geometry() }
}

export const model = { ...skull(), ...lamp(), body: body(), table: wood() }
