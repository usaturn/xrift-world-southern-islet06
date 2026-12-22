import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three'

/** 頂点を積み上げて 1 つの形状にまとめる。wind = (幹の高さ, 葉柄のしなり, 小葉の揺れ, 位相) */
export class Builder {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  col: number[] = []
  wind: number[] = []
  bone: number[] = []
  idx: number[] = []
  curBone = 0
  curWind: [number, number, number, number] = [0, 0, 0, 0]

  get count() {
    return this.pos.length / 3
  }
  vert(p: Vector3, n: Vector3, u: number, v: number, c: Color, wind = this.curWind) {
    this.pos.push(p.x, p.y, p.z)
    this.nor.push(n.x, n.y, n.z)
    this.uv.push(u, v)
    this.col.push(c.r, c.g, c.b)
    this.wind.push(wind[0], wind[1], wind[2], wind[3])
    this.bone.push(this.curBone)
    return this.count - 1
  }
  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c)
  }
  /** (nu+1)×(nv+1) の曲面。法線は隣の点から求める */
  surface(
    nu: number,
    nv: number,
    f: (u: number, v: number, out: Vector3) => void,
    color: (u: number, v: number, p: Vector3) => Color,
    wind?: (u: number, v: number) => [number, number, number, number],
    flip = false,
  ) {
    const base = this.count
    const p = new Vector3()
    const a = new Vector3()
    const b = new Vector3()
    const n = new Vector3()
    const e = 1e-3
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu
        const v = j / nv
        f(u, v, p)
        f(Math.min(u + e, 1), v, a)
        f(Math.max(u - e, 0), v, b)
        const du = a.clone().sub(b)
        f(u, Math.min(v + e, 1), a)
        f(u, Math.max(v - e, 0), b)
        n.crossVectors(a.sub(b), du)
        // 極で潰れる所は少し内側の点で求め直す
        if (n.lengthSq() < 1e-16) {
          const uu = Math.min(Math.max(u, 0.02), 0.98)
          const vv = Math.min(Math.max(v, 0.02), 0.98)
          f(uu + e, vv, a)
          f(uu - e, vv, b)
          du.copy(a).sub(b)
          f(uu, vv + e, a)
          f(uu, vv - e, b)
          n.crossVectors(a.sub(b), du)
        }
        n.normalize()
        if (flip) n.negate()
        this.vert(p, n, u, v, color(u, v, p), wind?.(u, v))
      }
    const w = nu + 1
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = base + j * w + i
        if (flip) this.idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w)
        else this.idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1)
      }
  }
  /** 折れ線に沿った管 */
  tube(
    path: Vector3[],
    radius: (t: number) => number,
    sides: number,
    color: (t: number, a: number) => Color,
    wind?: (t: number) => [number, number, number, number],
    uvScale = 1,
    squash = 1,
  ) {
    const base = this.count
    const t = new Vector3()
    const x = new Vector3(1, 0, 0)
    const y = new Vector3()
    const p = new Vector3()
    const n = new Vector3()
    let len = 0
    for (let j = 0; j < path.length; j++) {
      t.copy(path[Math.min(j + 1, path.length - 1)]).sub(path[Math.max(j - 1, 0)]).normalize()
      if (j === 0 && Math.abs(t.x) > 0.9) x.set(0, 0, 1)
      if (j > 0) len += path[j].distanceTo(path[j - 1])
      y.crossVectors(t, x).normalize()
      x.crossVectors(y, t).normalize()
      const s = j / (path.length - 1)
      const r = radius(s)
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2
        n.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a) * squash)
        p.copy(path[j]).addScaledVector(n, r)
        n.normalize()
        this.vert(p, n, i / sides, len * uvScale, color(s, a), wind?.(s))
      }
    }
    const w = sides + 1
    for (let j = 0; j < path.length - 1; j++)
      for (let i = 0; i < sides; i++) {
        const q = base + j * w + i
        this.idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w)
      }
  }
  build() {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3))
    g.setAttribute('aWind', new BufferAttribute(new Float32Array(this.wind), 4))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return g
  }
}

export const rgb = (r: number, g: number, b: number) => new Color(r, g, b)
export const mix = (a: Color, b: Color, t: number) => a.clone().lerp(b, Math.min(1, Math.max(0, t)))
export const v3 = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
