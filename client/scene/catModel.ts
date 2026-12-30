import { Solid, type Point } from './solid'

// The coat has no coloured markings. A low diffuse reflectance lets the
// skylight describe the facets without turning the face grey under the bulb.
const coat = 0x151c21
const hollow = 0x06080b
const guard = 0x202a2e
const sides = [-1, 1]

export function eyeSocket(s: number) {
  return {
    center: [s * 0.296, 0.066 + s * 0.01, 0.517] as Point,
    radius: s > 0 ? 0.117 : 0.107,
    angle: s * 0.245,
  }
}

function iris() {
  const eye = new Solid()
  const contour: [number, number][] = [
    [-1.09, 0.02],
    [-0.83, 0.48],
    [-0.46, 0.78],
    [0.13, 0.9],
    [0.64, 0.72],
    [1.04, 0.27],
    [1.11, 0.04],
    [0.79, -0.49],
    [0.42, -0.79],
    [-0.13, -0.88],
    [-0.72, -0.62],
  ]
  const rim = contour.map(([x, y]): Point => [x, y, 0])
  const core = contour.map(([x, y]): Point => [x * 0.9, y * 0.92, 0.047])
  eye.bridge(0xd5b873, rim, core)
  for (let j = 0; j < core.length; j++) {
    eye.face(j < 6 ? 0xffedbb : 0xfff9d8, core[j], core[(j + 1) % core.length], [0, 0, 0.086])
  }
  return eye.geometry()
}

// One continuous head from brow to chin. The flatter front leaves room for
// a smile which curves around the cheeks even when the head turns sideways.
function skull() {
  const face = new Solid()
  function section(y: number, w: number, front: number, back: number) {
    const arc = (k: number): Point => [w * k, y, front - 0.44 * (w * k) ** 2]
    return [
      arc(0),
      arc(0.46),
      arc(0.78),
      arc(1),
      [1.091 * w, y, 0.062],
      [0.77 * w, y, back * 0.77],
      [0, y, back],
      [-0.77 * w, y, back * 0.77],
      [-1.091 * w, y, 0.062],
      arc(-1),
      arc(-0.78),
      arc(-0.46),
    ] as Point[]
  }
  const sections = [
    section(0.432, 0.201, 0.218, -0.14),
    section(0.335, 0.439, 0.393, -0.303),
    section(0.15, 0.566, 0.507, -0.407),
    section(-0.06, 0.643, 0.535, -0.416),
    section(-0.221, 0.526, 0.519, -0.363),
    section(-0.385, 0.315, 0.453, -0.142),
    section(-0.453, 0.14, 0.335, 0.016),
  ]
  face.face(coat, ...sections[0])
  for (let i = 1; i < sections.length; i++)
    face.bridge(i === 1 ? guard : coat, sections[i - 1], sections[i])
  face.face(coat, ...sections.at(-1)!.slice().reverse())

  for (const s of sides) {
    const p = (x: number, y: number, z: number): Point => [s * x, y, z]
    const tip = p(s > 0 ? 0.68 : 0.741, s > 0 ? 0.754 : 0.779, -0.037)
    const inner = p(0.185, 0.34, 0.277),
      outer = p(0.604, 0.079, 0.222)
    const fold = p(0.517, 0.276, 0.357),
      back = p(0.456, 0.206, -0.308)
    const notch = p(0.604, 0.545, 0.133)
    face.face(guard, tip, inner, notch)
    face.face(coat, inner, fold, notch)
    face.face(hollow, notch, fold, outer)
    face.face(coat, notch, outer, tip)
    face.face(guard, tip, outer, back)
    face.face(coat, tip, back, inner)
    face.face(coat, back, outer, fold, inner)

    // Two broken points on each cheek and a pair of fine tapered whiskers.
    const fringe = p(0.789, -0.128, 0.15)
    face.face(coat, fringe, p(0.549, 0.11, 0.21), p(0.461, -0.19, 0.355))
    face.face(hollow, fringe, p(0.461, -0.19, 0.355), p(0.53, -0.093, -0.18))
    face.face(guard, fringe, p(0.53, -0.093, -0.18), p(0.549, 0.11, 0.21))
    face.face(coat, p(0.683, -0.256, 0.13), p(0.6, -0.08, 0.267), p(0.398, -0.292, 0.34))
    for (const j of [0, 1]) {
      const y = -0.101 - j * 0.04
      face.face(
        guard,
        p(0.46, y, 0.441),
        p(0.464, y - 0.014, 0.441),
        p(1.026 - j * 0.063, y + 0.06 - j * 0.148, 0.381),
      )
    }
    const { center, angle, radius } = eyeSocket(s)
    face.rod(
      hollow,
      [center[0] - 0.153 * Math.sin(angle), center[1], center[2] - 0.15],
      center,
      radius * 1.36,
      radius * 1.17,
      10,
    )
    face.face(hollow, p(0.071, -0.062, 0.533), [0, -0.117, 0.552], [0, -0.064, 0.591])
    face.face(guard, p(0.071, -0.062, 0.533), [0, -0.04, 0.53], [0, -0.064, 0.591])
  }
  return face.geometry()
}

function smile() {
  const mouth = new Solid()
  // u runs from corner to corner. Depth follows the muzzle, and the two
  // offset rows meet in an irregular sawtooth instead of a repeated texture.
  const lip = (u: number, drop: number, relief = 0): Point => {
    const x = u * 0.569
    const y = -0.161 + 0.134 * u * u + 0.047 * u ** 4 + 0.016 * u - drop * (0.158 - 0.149 * u * u)
    return [x, y, 0.551 - 0.387 * x * x - 0.19 * y * y + relief]
  }
  const n = 17
  const at = (i: number) => (2 * i) / n - 1
  for (let i = 0; i < n; i++) {
    const a = at(i),
      b = at(i + 1)
    mouth.face(0x030507, lip(a, 0), lip(b, 0), lip(b, 1), lip(a, 1))
    const fang = i === 3 || i === 13
    const depth = fang ? 1.22 : 0.61 + 0.161 * Math.cos(i * 4.12)
    const tip = lip(at(i + 0.51 + 0.094 * Math.sin(i * 3.5)), depth, 0.008)
    const root = lip(at(i + 0.098), 0.02, 0.007)
    const edge = lip(at(i + 0.92), 0.025, 0.007)
    const ridge = lip(at(i + 0.59), 0.011, 0.013)
    mouth.face(i % 4 === 0 ? 0xdecaa4 : 0xf0dfba, root, ridge, tip)
    mouth.face(0xb7ab92, ridge, edge, tip)
    if (i > 0)
      mouth.face(
        0xa79e88,
        lip(at(i - 0.42), 0.93, 0.005),
        lip(a, 0.448 + 0.093 * Math.sin(i), 0.004),
        lip(at(i + 0.41), 0.94, 0.005),
      )
  }
  return mouth.geometry()
}

function body() {
  const cat = new Solid()
  // Hunched spine, a pinched ribcage, high shoulders, elbows on the table.
  cat.tube(
    coat,
    [
      [0, -0.74, -0.37, 0.37],
      [0, -0.2, -0.357, 0.475],
      [0, 0.39, -0.352, 0.313],
      [0, 0.813, -0.328, 0.436],
      [0, 1.011, -0.211, 0.279],
      [0, 1.196, 0.082, 0.192],
      [0, 1.323, 0.173, 0.25],
    ],
    9,
  )
  for (const s of sides) {
    const high = s > 0 ? 0 : 0.1
    cat.tube(
      coat,
      [
        [s * 0.219, 0.82, -0.306, 0.236],
        [s * 0.526, 0.878 + high, -0.232, 0.204],
        [s * 0.756, 0.727 + high, -0.108, 0.153],
        [s * 1.093, 0.332, 0.362, 0.102],
        [s * 1.219, 0.129, 0.562, 0.108],
      ],
      7,
    )
  }
  return cat.geometry()
}

// Local origin at the elbow. The thumb slips behind the fan and the other
// claws curl over the printed side. The other arm mirrors the same mesh.
function forearm() {
  const paw = new Solid()
  paw.tube(
    coat,
    [
      [0.048, 0.004, -0.051, 0.091],
      [-0.04, -0.012, 0.041, 0.119],
      [-0.435, -0.006, 0.108, 0.101],
      [-0.603, 0.005, 0.098, 0.075],
      [-0.747, 0.025, 0.091, 0.105],
    ],
    7,
  )
  paw.poly(coat, [-0.744, 0.016, 0.084], [0.188, 0.14, 0.147], [0, 0, -0.26])
  paw.tube(
    coat,
    [
      [-0.725, 0.043, 0.028, 0.052],
      [-0.824, 0.068, -0.064, 0.049],
      [-0.936, 0.104, -0.053, 0.022],
      [-0.96, 0.137, -0.026, 0.004],
    ],
    5,
  )
  for (let j = 0; j < 3; j++) {
    const y = 0.117 - j * 0.062
    const x = -0.933 + j * 0.044
    const z = 0.141 + j * 0.026
    paw.tube(
      guard,
      [
        [-0.676, y - 0.061, 0.114, 0.054],
        [x + 0.11, y, z + 0.012, 0.044],
        [x, y - 0.012, z, 0.032],
        [x - 0.072, y - 0.049, z - 0.026, 0.019],
        [x - 0.091, y - 0.095, z - 0.05, 0.002],
      ],
      5,
    )
  }
  return paw.geometry()
}

export const catModel = {
  body: body(),
  forearm: forearm(),
  head: skull(),
  teeth: smile(),
  iris: iris(),
}
