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
