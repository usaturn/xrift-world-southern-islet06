import { BufferAttribute, Color, Matrix4, Vector3 } from 'three'
import { Builder, mix, rgb, v3 } from './builder'
import { noise2, smoothstep } from './shore'
import { LOW } from './shared'

/**
 * スナガニ。頂点は骨ごとの局所座標で作り、骨の行列を毎フレーム直接決める。
 * 骨: 0 胴、1..16 脚（上・下 × 8）、17..22 はさみ（腕・掌・指 × 2）、23・24 眼
 */
export const BONES = 25
const TAU = Math.PI * 2
export const L1 = 0.036
export const L2 = 0.05

export interface CrabLook {
  shell: Color
  dark: Color
  pale: Color
  leg: Color
}
export const LOOKS: CrabLook[] = [
  { shell: rgb(0.54, 0.4, 0.21), dark: rgb(0.2, 0.135, 0.08), pale: rgb(0.75, 0.68, 0.55), leg: rgb(0.6, 0.46, 0.27) },
  { shell: rgb(0.42, 0.095, 0.035), dark: rgb(0.13, 0.03, 0.022), pale: rgb(0.72, 0.42, 0.22), leg: rgb(0.52, 0.13, 0.045) },
  { shell: rgb(0.56, 0.36, 0.14), dark: rgb(0.18, 0.1, 0.045), pale: rgb(0.78, 0.66, 0.46), leg: rgb(0.62, 0.42, 0.18) },
]

export function buildCrab(look: CrabLook, bigSide: number) {
  const b = new Builder()
  const hi = LOW ? 0.6 : 1
  // ---- 甲羅: 角ばった台形。前縁に眼窩、背に溝と細かな粒 ----
  b.curBone = 0
  b.surface(
    Math.round(56 * hi),
    Math.round(34 * hi),
    (u, v, o) => {
      const a = u * TAU
      const p = v * Math.PI
      const sp = Math.pow(Math.sin(p), 0.62)
      const cx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.55)
      const cz = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.7)
      let x = cx * sp * 0.0335
      let z = cz * sp * 0.0265
      x *= 1 + 0.16 * (z / 0.0265)
      let y = Math.cos(p) * (Math.cos(p) > 0 ? 0.0145 : 0.0125)
      const top = Math.max(0, Math.cos(p))
      // 眼窩
      const socket = Math.exp(-(((Math.abs(x) - 0.017) / 0.0085) ** 2)) * smoothstep(0.014, 0.026, z) * Math.exp(-(((y - 0.004) / 0.006) ** 2))
      z -= socket * 0.0065
      // H 字の溝
      const g = Math.exp(-(((Math.abs(x) - 0.012) / 0.0022) ** 2)) * smoothstep(-0.02, -0.006, z) * (1 - smoothstep(0.004, 0.016, z))
      const h = Math.exp(-(((z + 0.001) / 0.002) ** 2)) * (1 - smoothstep(0.01, 0.014, Math.abs(x)))
      y -= (g + h) * 0.0013 * top
      y += (noise2(x * 900 + 50, z * 900) - 0.5) * 0.0007 * top
      o.set(x, y, z)
    },
    (_u, _v, p) => {
      const spot = noise2(p.x * 230 + 9, p.z * 230) * 0.65 + noise2(p.x * 700, p.z * 700 + 5) * 0.35
      const c = mix(look.shell, look.dark, smoothstep(0.42, 0.66, spot) * 0.85)
      const m = mix(c, look.pale, smoothstep(0.72, 0.8, noise2(p.x * 480, p.z * 480 + 30)) * 0.5)
      return mix(m, look.pale, smoothstep(0.0, -0.006, p.y))
    },
    undefined,
    true,
  )
  // 口器
  for (const s of [-1, 1])
    b.surface(10, 8, (u, v, o) => o.set(s * 0.0045 + Math.cos(u * TAU) * Math.sin(v * Math.PI) * 0.0042, -0.004 + Math.cos(v * Math.PI) * 0.0065, 0.0238 + Math.sin(u * TAU) * Math.sin(v * Math.PI) * 0.0028), () => look.pale.clone().multiplyScalar(0.85), undefined, true)

  const seg = (len: number, r0: number, rm: number, r1: number, flat: number, col: (t: number, a: number) => Color, bend = 0, from = v3()) => {
    const n = 7
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n
      return v3(len * t, bend * Math.sin(Math.PI * t), 0).add(from)
    })
    b.tube(pts, (t) => (t < 0.5 ? r0 + (rm - r0) * Math.sin(t * Math.PI) : r1 + (rm - r1) * Math.sin(t * Math.PI)) * (t === 0 || t === 1 ? 0.55 : 1), LOW ? 6 : 9, col, undefined, 1, flat)
  }
  const legCol = (dark: number) => (t: number, a: number) =>
    mix(mix(look.leg, look.dark, smoothstep(0.5, 0.75, noise2(t * 9 + dark * 20, a * 1.6)) * 0.6), look.pale, a > Math.PI ? 0.4 : 0).multiplyScalar(0.9 + 0.1 * t)
  for (let i = 0; i < 8; i++) {
    const j = i % 4
    const k = j === 3 ? 0.84 : j === 0 ? 0.93 : 1
    b.curBone = 1 + i * 2
    seg(L1 * k, 0.0034, 0.0056, 0.003, 0.5, legCol(i))
    b.curBone = 2 + i * 2
    seg(L2 * k * 0.6, 0.0029, 0.0036, 0.0025, 0.6, legCol(i + 9), 0.002)
    // 爪先
    const p = [0, 0.35, 0.7, 1].map((t) => v3(L2 * k * (0.58 + 0.42 * t), 0.0012 * Math.sin(t * 3), 0))
    b.tube(p, (t) => 0.0025 * (1 - t) + 0.0003, 6, (t) => mix(look.leg, rgb(0.16, 0.1, 0.07), t))
    // 脚の毛
    if (!LOW)
      for (let h = 0; h < 14; h++) {
        const x = L2 * k * (0.1 + 0.06 * h)
        const s = h % 2 ? 1 : -1
        b.tube([v3(x, 0, 0), v3(x + 0.003, 0.0015, s * 0.0062)], (t) => 0.00025 * (1.2 - t), 3, () => rgb(0.42, 0.33, 0.2))
      }
  }
  // ---- はさみ: 片方が大きい ----
  for (const [n, s] of [[0, -1], [1, 1]]) {
    const k = s === bigSide ? 1.28 : 0.86
    const g = (t: number, a: number) => mix(mix(look.leg, look.shell, 0.5), look.pale, 0.35 * t + (a > Math.PI ? 0.35 : 0)).multiplyScalar(0.92 + 0.12 * noise2(t * 14, a * 3 + n * 7))
    b.curBone = 17 + n * 3
    seg(0.02 * k, 0.0036, 0.0055, 0.0045, 0.8, g)
    b.curBone = 18 + n * 3
    // 掌から動かない指まで
    b.surface(
      16, 18,
      (u, v, o) => {
        const a = u * TAU
        const palm = v < 0.62 ? Math.pow(Math.sin(Math.min(1, v / 0.36) * Math.PI * 0.5), 0.6) : 1 - smoothstep(0.6, 1.02, v)
        const r = (0.0006 + 0.0088 * palm * (v > 0.6 ? 0.72 : 1)) * k
        const drop = v > 0.55 ? -0.0042 * smoothstep(0.55, 0.72, v) + 0.0035 * smoothstep(0.8, 1, v) : 0
        const tooth = v > 0.64 && Math.sin(a) > 0.6 ? 0.0007 * Math.max(0, Math.sin(v * 95)) : 0
        o.set(v * 0.036 * k, (Math.sin(a) * r * 1.05 + drop * k) + tooth * k, Math.cos(a) * r * 0.62)
      },
      (u, v) => mix(g(v * 0.5, u * TAU), rgb(0.82, 0.76, 0.68), smoothstep(0.6, 0.95, v)),
    )
    b.curBone = 19 + n * 3
    b.tube(
      [0, 0.25, 0.5, 0.75, 1].map((t) => v3(0.0165 * k * t, (0.0035 * Math.sin(t * Math.PI) - 0.0025 * t) * k, 0)),
      (t) => (0.0034 * (1 - t) + 0.0004) * k, 8,
      (t) => mix(g(0.3, 1), rgb(0.82, 0.76, 0.68), t), undefined, 1, 0.75,
    )
  }
  // ---- 眼柄と眼 ----
  for (const n of [0, 1]) {
    b.curBone = 23 + n
    b.tube([v3(), v3(0, 0.006, 0.0006), v3(0, 0.0105, 0.001)], (t) => 0.0017 + 0.0003 * t, 7, () => look.leg)
    b.surface(12, 10, (u, v, o) => o.set(Math.cos(u * TAU) * Math.sin(v * Math.PI) * 0.0033, 0.0142 - Math.cos(v * Math.PI) * -0.0054, Math.sin(u * TAU) * Math.sin(v * Math.PI) * 0.0033 + 0.001), () => rgb(0.018, 0.014, 0.012), undefined, true)
  }
  const g = b.build()
  g.deleteAttribute('aWind')
  g.deleteAttribute('uv')
  const n = b.count
  const si = new Uint16Array(n * 4)
  const sw = new Float32Array(n * 4)
  b.bone.forEach((k, i) => {
    si[i * 4] = k
    sw[i * 4] = 1
  })
  g.setAttribute('skinIndex', new BufferAttribute(si, 4))
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4))
  return g
}

const X = v3()
const Y = v3()
const Z = v3()
/** a から b へ X 軸を向け、up 側に Y 軸を置く行列 */
export function aim(out: Matrix4, a: Vector3, b: Vector3, up: Vector3) {
  X.subVectors(b, a).normalize()
  Z.crossVectors(X, up).normalize()
  Y.crossVectors(Z, X)
  return out.makeBasis(X, Y, Z).setPosition(a)
}
