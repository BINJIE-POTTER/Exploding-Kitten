import { Solid, type Point } from './solid'

function wood() {
  const table = new Solid()
  const n = 32
  table.cylinder(0x29201b, -0.169, 2.448, 2.401, 0.239, n)
  table.cylinder(0x504133, -0.075, 2.514, 2.481, 0.103, n)
  table.cylinder(0x72604b, -0.025, 2.483, 2.514, 0.033, n)
  table.cylinder(0x41342a, -0.012, 2.483, 2.481, 0.012, n)

  // Cut a few broad boards out of the same polygon as the bevel. The thin
  // seams recede in perspective without adding noise beneath the cards.
  const radius = 2.481
  const breaks = [-radius, -1.89, -1.21, -0.368, 0.409, 1.287, 1.995, radius]
  const tones = [0x64513f, 0x665542, 0x685744, 0x62533f, 0x665642, 0x63523f, 0x665542]
  const edge = (x: number, s: number): Point => {
    const a = (2 * Math.PI) / n
    const i = Math.floor(Math.acos(x / radius) / a)
    const mid = (i + 0.5) * a
    const z = (radius * Math.cos(a / 2) - x * Math.cos(mid)) / Math.sin(mid)
    return [x, 0, s * z]
  }
  for (let j = 0; j < tones.length; j++) {
    const left = breaks[j] + 0.0039,
      right = breaks[j + 1] - 0.0039
    const arc = [left, right]
    for (let i = 1; i < n / 2; i++) {
      const x = radius * Math.cos((i * 2 * Math.PI) / n)
      if (left < x && x < right) arc.push(x)
    }
    arc.sort((a, b) => a - b)
    table.face(tones[j], ...arc.map((x) => edge(x, 1)), ...arc.reverse().map((x) => edge(x, -1)))
  }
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
  shell.cylinder(0x52504a, 0.012, 0.49, 0.49, 0.023, 16)
  bulb.cylinder(0xf6bb6e, -0.006, 0.473, 0.468, 0.012, 16)
  bulb.cylinder(0xffd695, -0.014, 0.413, 0.371, 0.007, 16)
  bulb.cylinder(0xffdf9e, -0.036, 0.058, 0.072, 0.058, 11)
  bulb.cylinder(0xfff2ba, -0.089, 0.072, 0.112, 0.058, 11)
  bulb.cylinder(0xfffad6, -0.141, 0.112, 0.099, 0.046, 11)
  bulb.cylinder(0xffe9ac, -0.185, 0.099, 0.049, 0.042, 11)
  return { shell: shell.geometry(), bulb: bulb.geometry() }
}
export const model = { ...lamp(), table: wood() }
