export type Mode = 'home' | 'lobby' | 'match'
export type TableLight = { ready: boolean; focus: 'stock' | 'pile' | null }
export type CameraPlan = {
  y: number
  z: number
  pitch: number
  focal: number
  cx: number
  cy: number
  lamp: number
  cat: number
  table: number
  wide: boolean
  hero: boolean
}

// Units are shared by the model and the accessible DOM hit targets. The
// origin is the centre of the table, Y is up and +Z faces the player.
export const STACK_X = 0.665
export const STACK_WIDTH = 0.805
export const STACK_Z = -0.03
export const stockHeight = (stock: number) => Math.min(0.181, 0.018 + stock * 0.00333)
export const catDepth = (plan: CameraPlan) => (plan.wide && plan.hero ? -2.21 : -2.08)
export function cameraPlan(width: number, height: number, mode: Mode): CameraPlan {
  const wide = width > height
  const hero = mode !== 'match'
  if (hero && wide) {
    return {
      wide,
      hero,
      y: 2.55,
      z: 3.48,
      pitch: 0.28,
      focal: Math.min(1.065 * height, 0.895 * width),
      cx: 0.695 * width,
      cy: 0.524 * height,
      lamp: 2.711,
      cat: 1.215,
      table: 1.1,
    }
  }
  if (hero) {
    const lower = mode === 'lobby'
    const compact = height <= 612
    return {
      wide,
      hero,
      y: 3.25,
      z: 4.4,
      pitch: 0.43,
      focal: Math.min(height * (lower ? 0.734 : compact ? 0.752 : 0.824), width * 1.97),
      cx: width * 0.5,
      cy: height * (lower ? 0.304 : compact ? 0.319 : 0.36),
      lamp: lower ? 2.763 : 2.776,
      cat: 1.104,
      table: 1,
    }
  }
  if (wide) {
    return {
      wide,
      hero,
      y: 4.1,
      z: 5.5,
      pitch: 0.467,
      focal: height * 0.811,
      cx: width * 0.5,
      cy: height * 0.28,
      lamp: 2.888,
      cat: 1.015,
      table: Math.max(1, Math.min((width / height) * 0.895, 1.52)),
    }
  }
  return {
    wide,
    hero,
    y: 4.1,
    z: 4.4,
    pitch: 0.604,
    focal: Math.min(0.646 * height, 1.48 * width),
    cx: width * 0.5,
    cy: height * 0.303,
    lamp: 3.01,
    cat: 1,
    table: 1,
  }
}

export function project(plan: CameraPlan, x: number, y: number, z: number) {
  const a = plan.pitch,
    dy = y - plan.y,
    dz = z - plan.z
  const depth = -dy * Math.sin(a) - dz * Math.cos(a)
  const scale = plan.focal / depth
  return { x: plan.cx + x * scale, y: plan.cy - (dy * Math.cos(a) - dz * Math.sin(a)) * scale, scale }
}
export function tableMarks(w: number, h: number, stock?: number) {
  const p = cameraPlan(w, h, 'match')
  const deck = project(p, -STACK_X, stock === undefined ? 0.176 : stockHeight(stock) + 0.019, STACK_Z)
  const pile = project(p, STACK_X, 0.035, STACK_Z)
  return {
    deck,
    pile,
    cardWidth: deck.scale * STACK_WIDTH,
    cat: project(p, 0, 0.38, -1.5),
    center: { x: p.cx, y: (deck.y + pile.y) * 0.5 },
  }
}
