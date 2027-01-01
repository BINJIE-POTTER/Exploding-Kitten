import { Solid, type Point } from './solid'

// Clip the rim polygon at a plank boundary. The planks share the table's
// silhouette and have real edges, with one solid colour on each top.
function trim(points: Point[], edge: number, side: 1 | -1) {
  const result: Point[] = []
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length]
    const inside = (a[0] - edge) * side >= 0
    if (inside) result.push(a)
    if (inside !== (b[0] - edge) * side >= 0) {
      const t = (edge - a[0]) / (b[0] - a[0])
      result.push([edge, a[1], a[2] + t * (b[2] - a[2])])
    }
  }
  return result
}

function tabletop() {
  const table = new Solid()
  const sides = 14
  table.cylinder(0x261e19, -0.183, 2.476, 2.384, 0.19, sides)
  table.cylinder(0x41352b, -0.068, 2.514, 2.476, 0.056, sides)
  table.cylinder(0x31231a, -0.036, 2.462, 2.514, 0.024, sides)
  const rim = Array.from({ length: sides }, (_, i): Point => {
    const angle = (i * 2 * Math.PI) / sides
    return [2.462 * Math.sin(angle), -0.024, 2.462 * Math.cos(angle)]
  })
  const ends = [-2.5, -1.82, -1.14, -0.44, 0.31, 1.035, 1.786, 2.5]
  const tones = [0x614f3b, 0x544737, 0x67543e, 0x584937, 0x634f3a, 0x544637, 0x65523c]
  tones.forEach((tone, i) => {
    const left = ends[i] + 0.009
    const right = ends[i + 1] - 0.009
    const base = trim(trim(rim, left, 1), right, -1)
    const lip = base.map(([x, , z]): Point => [x, -0.009, z])
    const top = base.map(([x, , z]): Point => {
      const inset = x === left ? 0.012 : x === right ? -0.012 : 0
      return [x + inset, 0, z * 0.996]
    })
    table.bridge(0x30241c, base, lip)
    table.bridge(tone, lip, top)
    table.face(tone, ...top)
  })
  return table.geometry().rotateY(-0.19)
}

function lamp() {
  const shell = new Solid(),
    bulb = new Solid()
  // Heavy black enamel and a rolled metal lip around a small pear-shaped bulb.
  shell.cylinder(0x14181a, 1.18, 0.013, 0.013, 1.65, 8)
  shell.cylinder(0x343c3b, 0.363, 0.039, 0.057, 0.049, 9)
  shell.cylinder(0x252f31, 0.312, 0.082, 0.094, 0.087, 12)
  shell.cylinder(0x65645a, 0.354, 0.086, 0.09, 0.018, 12)
  shell.cylinder(0x4b514c, 0.301, 0.118, 0.127, 0.052, 12)
  shell.cylinder(0x343d3c, 0.238, 0.128, 0.196, 0.086, 16)
  shell.cylinder(0x293637, 0.175, 0.196, 0.249, 0.042, 16)
  shell.cylinder(0x253134, 0.107, 0.249, 0.444, 0.095, 16)
  shell.cylinder(0x1b2326, 0.037, 0.444, 0.473, 0.049, 16)
  shell.cylinder(0x635748, 0.012, 0.49, 0.49, 0.023, 16)
  bulb.cylinder(0xf6bb6e, -0.006, 0.473, 0.468, 0.012, 16)
  bulb.cylinder(0xffd695, -0.014, 0.413, 0.371, 0.007, 16)
  bulb.cylinder(0xffdf9e, -0.036, 0.058, 0.072, 0.058, 11)
  bulb.cylinder(0xfff2ba, -0.089, 0.072, 0.112, 0.058, 11)
  bulb.cylinder(0xfff0bf, -0.141, 0.112, 0.099, 0.046, 11)
  bulb.cylinder(0xffe2a2, -0.185, 0.099, 0.049, 0.042, 11)
  return { shell: shell.geometry(), bulb: bulb.geometry() }
}
export const model = { ...lamp(), table: tabletop() }
