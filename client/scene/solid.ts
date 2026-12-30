import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three'
export type Point = [number, number, number]
export type Joint = [...Point, radius: number]
const up = new Vector3(0, 1, 0)

// Bake a cluster of rigid low-poly parts into a single vertex-coloured draw.
// Moving parts (pupils, head, paws, pendant) keep their own pivots.
export class Solid {
  private positions: number[] = []
  private colors: number[] = []
  face(hex: number, ...points: Point[]) {
    const color = new Color(hex)
    for (let i = 1; i < points.length - 1; i++) {
      this.positions.push(...points[0], ...points[i], ...points[i + 1])
      for (let j = 0; j < 3; j++) this.colors.push(color.r, color.g, color.b)
    }
  }
  shape(
    geometry: BufferGeometry,
    hex: number,
    at: Point,
    scale: Point = [1, 1, 1],
    q = new Quaternion(),
  ) {
    const m = new Matrix4().compose(new Vector3(...at), q, new Vector3(...scale))
    const color = new Color(hex)
    const attribute = geometry.getAttribute('position'),
      indices = geometry.getIndex()
    const v = new Vector3()
    for (let i = 0; i < (indices?.count ?? attribute.count); i++) {
      v.fromBufferAttribute(attribute, indices ? indices.getX(i) : i).applyMatrix4(m)
      this.positions.push(v.x, v.y, v.z)
      this.colors.push(color.r, color.g, color.b)
    }
    geometry.dispose()
  }
  poly(color: number, at: Point, size: Point, rotate: Point = [0, 0, 0]) {
    this.shape(
      new IcosahedronGeometry(1),
      color,
      at,
      size,
      new Quaternion().setFromEuler(new Euler(...rotate)),
    )
  }
  box(color: number, at: Point, size: Point, rotate: Point = [0, 0, 0]) {
    this.shape(
      new BoxGeometry(...size),
      color,
      at,
      [1, 1, 1],
      new Quaternion().setFromEuler(new Euler(...rotate)),
    )
  }
  rod(color: number, from: Point, to: Point, base: number, top = base, n = 6) {
    const a = new Vector3(...from),
      b = new Vector3(...to)
    const dir = b.clone().sub(a)
    this.shape(
      new CylinderGeometry(top, base, dir.length(), n),
      color,
      a.lerp(b, 0.5).toArray(),
      [1, 1, 1],
      new Quaternion().setFromUnitVectors(up, dir.normalize()),
    )
  }
  // Join equal-length cross sections. Shared contours keep the silhouette
  // continuous, but each triangle keeps its own flat normal.
  bridge(color: number, a: Point[], b: Point[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      this.face(color, a[i], a[j], b[j], b[i])
    }
  }
  tube(color: number, joints: Joint[], sides = 6) {
    const path = joints.map(([x, y, z]) => new Vector3(x, y, z))
    const axis = new Vector3(0, 0, 1)
    let ring: Point[] = []
    for (let i = 0; i < path.length; i++) {
      const tangent = new Vector3()
        .subVectors(path[i + 1] ?? path[i], path[i - 1] ?? path[i])
        .normalize()
      if (Math.abs(tangent.dot(axis)) > 0.999) axis.set(1, 0, 0)
      const across = new Vector3().crossVectors(axis, tangent).normalize()
      axis.crossVectors(tangent, across)
      const radius = joints[i][3]
      const next = Array.from({ length: sides }, (_, k): Point => {
        const a = (k * 2 * Math.PI) / sides
        return path[i]
          .clone()
          .addScaledVector(across, Math.cos(a) * radius)
          .addScaledVector(axis, Math.sin(a) * radius)
          .toArray()
      })
      if (i === 0) this.face(color, ...next.slice().reverse())
      else this.bridge(color, ring, next)
      ring = next
    }
    this.face(color, ...ring)
  }
  cylinder(color: number, y: number, top: number, bottom: number, h: number, n = 14) {
    this.shape(new CylinderGeometry(top, bottom, h, n), color, [0, y, 0])
  }
  geometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    g.computeVertexNormals()
    return g
  }
}
