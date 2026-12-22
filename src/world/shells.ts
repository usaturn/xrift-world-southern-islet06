import type { Color } from 'three'
import { Builder, mix, rgb, v3 } from './builder'
import { lerp, noise2, rng, smoothstep } from './shore'
import { LOW } from './shared'

const TAU = Math.PI * 2
const q = LOW ? 0.6 : 1

interface Spiral {
  turns: number
  /** 1 回転で大きくなる倍率 */
  w: number
  /** 殻頂から殻口までの高さ・巻きの半径・管の半径（横・縦） */
  t: number
  d: number
  a: number
  b: number
  cords?: number
  ribs?: number
  ribDepth?: number
  knob?: number
  color: (phi: number, turn: number, k: number) => Color
  inner: Color
}

/** Raup の式による巻貝。最後の口は内側へ窪ませる */
function spiral(o: Spiral) {
  const b = new Builder()
  const end = o.turns * TAU
  const nu = Math.round(o.turns * 26 * q)
  const nv = Math.round(20 * q)
  const at = (th: number, ph: number, s = 1, back = 0) => {
    const k = Math.pow(o.w, (th - end) / TAU)
    const lip = 1 + 0.16 * smoothstep(end - 0.7, end, th)
    const c = Math.cos(ph)
    let r = s * lip
    if (o.cords) r *= 1 + 0.035 * Math.cos(ph * o.cords)
    if (o.ribs) r *= 1 + (o.ribDepth ?? 0.06) * Math.max(0, Math.cos((th * o.ribs) / 1)) * Math.max(0, c + 0.4)
    if (o.knob) r *= 1 + o.knob * Math.pow(Math.max(0, Math.cos(th * 9)), 2) * Math.exp(-(((ph - 0.75) / 0.35) ** 2))
    const rad = o.d * k + o.a * k * r * c
    const a = th - back
    return v3(Math.cos(a) * rad, -o.t * k + o.b * k * r * Math.sin(ph) + o.t * 0.5, Math.sin(a) * rad)
  }
  b.surface(
    nu,
    nv,
    (u, v, out) => out.copy(at(u * end, v * TAU)),
    (u, v) => o.color(v * TAU, u * o.turns, Math.pow(o.w, u * o.turns - o.turns)),
  )
  b.surface(
    10,
    nv,
    (u, v, out) => out.copy(at(end - u * 0.9, v * TAU, 0.93 * (1 - u * 0.75))),
    (u) => o.inner.clone().multiplyScalar(1 - 0.7 * u),
    undefined,
    true,
  )
  return b.build()
}

interface Valve {
  ribs: number
  ribDepth: number
  height: number
  spread: number
  skew: number
  ears?: boolean
  color: (u: number, ang: number) => Color
}

/** 二枚貝の片方の殻。蝶番を原点に扇形へ広げる */
function valve(o: Valve) {
  const b = new Builder()
  const nu = Math.round((o.ribs > 0 ? Math.max(o.ribs * 4, 48) : 44) * q)
  const nv = Math.round(20 * q)
  const f = (inner: number) => (u: number, v: number, out: ReturnType<typeof v3>) => {
    const a = (u - 0.5) * 2 * o.spread
    const e = Math.abs(u - 0.5) * 2
    const R = (1 - 0.3 * Math.pow(e, 2.6)) * (1 + o.skew * Math.sin(a))
    const edge = Math.pow(1 - Math.pow(e, 5), 0.5)
    const rib = o.ribs ? Math.cos(u * o.ribs * TAU) * o.ribDepth * v * edge : 0
    const grow = 0.006 * Math.sin(v * 46) * v
    const h = o.height * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + Math.pow(v, 0.72) * 0.94)), 0.85) * edge
    const rr = v * (R + (v > 0.93 ? rib * 0.6 : 0))
    out.set(Math.sin(a) * rr, h + rib + grow - inner, Math.cos(a) * rr - 0.5)
  }
  b.surface(nu, nv, f(0), (u, v) => o.color(v, u), undefined, true)
  b.surface(Math.round(nu / 2), Math.round(nv / 2), f(0.025), (_, v) => mix(rgb(0.82, 0.76, 0.7), rgb(0.7, 0.55, 0.52), v))
  if (o.ears)
    for (const s of [-1, 1]) {
      const n = v3(0, 1, 0)
      const c = o.color(0.4, 0.5)
      const i = b.vert(v3(0, 0.03, -0.52), n, 0, 0, c)
      b.vert(v3(s * 0.3, 0.012, -0.5), n, 0, 0, c)
      b.vert(v3(s * 0.27, 0.02, -0.33), n, 0, 0, c)
      b.vert(v3(s * 0.06, 0.05, -0.4), n, 0, 0, c)
      if (s > 0) b.idx.push(i, i + 2, i + 1, i, i + 3, i + 2)
      else b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
  return b.build()
}

export interface ShellKind {
  geo: ReturnType<Builder['build']>
  /** 実寸[m]の範囲 */
  size: [number, number]
  count: number
  /** 砂に置いたときの向き。side: 横倒し、flat: 伏せ、up: 立てる */
  pose: 'side' | 'flat' | 'any'
  sink: number
}

export function shellKinds(): ShellKind[] {
  const n = (x: number) => Math.round(x * (LOW ? 0.55 : 1))
  const out: ShellKind[] = []
  // キリガイダマシ: 細長い巻貝
  out.push({
    geo: spiral({
      turns: 10, w: 1.27, t: 1, d: 0.115, a: 0.125, b: 0.125, cords: 6,
      color: (p, t) => mix(rgb(0.72, 0.55, 0.38), rgb(0.42, 0.24, 0.13), 0.5 + 0.5 * Math.sin(p * 2 + 1) * Math.sin(t * 9 + p * 3)),
      inner: rgb(0.7, 0.55, 0.42),
    }), size: [0.045, 0.085], count: n(46), pose: 'side', sink: 0.12,
  })
  // タマガイ: 丸く滑らか
  out.push({
    geo: spiral({
      turns: 4.6, w: 2.1, t: 0.42, d: 0.3, a: 0.36, b: 0.4,
      color: (p, t, k) => mix(mix(rgb(0.78, 0.63, 0.47), rgb(0.55, 0.36, 0.24), smoothstep(0.2, 0.9, Math.sin(p * 1.5 - 0.4))), rgb(0.35, 0.28, 0.33), 1 - smoothstep(0.02, 0.2, k)).multiplyScalar(0.92 + 0.1 * Math.sin(t * 40)),
      inner: rgb(0.62, 0.4, 0.3),
    }), size: [0.03, 0.055], count: n(40), pose: 'any', sink: 0.28,
  })
  // ホネガイの仲間に似た、こぶのある巻貝
  out.push({
    geo: spiral({
      turns: 6, w: 1.62, t: 0.92, d: 0.2, a: 0.25, b: 0.34, cords: 9, ribs: 9, ribDepth: 0.1, knob: 0.4,
      color: (p, t) => mix(rgb(0.8, 0.68, 0.54), rgb(0.5, 0.27, 0.15), smoothstep(0.1, 0.9, Math.sin(p * 4) * 0.5 + noise2(t * 9, p * 2))),
      inner: rgb(0.85, 0.48, 0.36),
    }), size: [0.05, 0.095], count: n(34), pose: 'side', sink: 0.2,
  })
  // アマオブネ: 縞の小さな貝
  out.push({
    geo: spiral({
      turns: 3.4, w: 2.7, t: 0.3, d: 0.26, a: 0.42, b: 0.4,
      color: (p, t) => (Math.sin(t * 52 + 2.4 * Math.sin(p * 5)) > 0.1 ? rgb(0.8, 0.74, 0.62) : rgb(0.09, 0.075, 0.07)),
      inner: rgb(0.85, 0.8, 0.7),
    }), size: [0.018, 0.03], count: n(70), pose: 'any', sink: 0.2,
  })
  const band = (v: number, f: number, s: number) => 0.5 + 0.5 * Math.sin(v * f + s)
  // イタヤガイ・ザルガイ・ハマグリ・サクラガイ
  out.push({
    geo: valve({
      ribs: 17, ribDepth: 0.026, height: 0.24, spread: 1.05, skew: 0, ears: true,
      color: (v, u) => mix(rgb(0.86, 0.62, 0.48), rgb(0.62, 0.22, 0.14), band(v, 24, 0) * 0.7 * v + 0.2 * noise2(u * 30, v * 6)),
    }), size: [0.05, 0.085], count: n(46), pose: 'flat', sink: 0.06,
  })
  out.push({
    geo: valve({
      ribs: 25, ribDepth: 0.02, height: 0.4, spread: 1.28, skew: 0.05,
      color: (v, u) => mix(rgb(0.86, 0.8, 0.68), rgb(0.66, 0.42, 0.24), smoothstep(0.55, 0.8, noise2(u * 22, v * 9)) * 0.8 + 0.25 * band(v, 32, 1)),
    }), size: [0.035, 0.06], count: n(60), pose: 'flat', sink: 0.08,
  })
  out.push({
    geo: valve({
      ribs: 0, ribDepth: 0, height: 0.32, spread: 1.36, skew: 0.17,
      color: (v, u) => mix(rgb(0.85, 0.78, 0.66), rgb(0.5, 0.36, 0.26), Math.pow(band(v, 38, u * 3), 3) * 0.55 + 0.45 * smoothstep(0.6, 0.72, noise2(u * 9 + v * 6, v * 13))),
    }), size: [0.03, 0.06], count: n(70), pose: 'flat', sink: 0.08,
  })
  out.push({
    geo: valve({
      ribs: 0, ribDepth: 0, height: 0.16, spread: 1.32, skew: 0.22,
      color: (v) => mix(rgb(0.93, 0.68, 0.64), rgb(0.85, 0.42, 0.42), band(v, 17, 0) * 0.6),
    }), size: [0.018, 0.032], count: n(90), pose: 'flat', sink: 0.04,
  })
  // タカラガイ: 斑点と細い口
  const cow = new Builder()
  cow.surface(
    Math.round(36 * q), Math.round(24 * q),
    (u, v, o) => {
      const a = u * TAU
      const p = v * Math.PI
      const r = Math.sin(p)
      const y = Math.sin(a) * r * 0.36
      o.set(Math.cos(a) * r * 0.37 * (1 - 0.12 * Math.cos(p)), y < 0 ? y * 0.55 : y, -Math.cos(p) * 0.5)
      if (y < 0) o.y += 0.1 * Math.exp(-((Math.cos(a) * r * 8) ** 2))
    },
    (u, v) => {
      const y = Math.sin(u * TAU) * Math.sin(v * Math.PI)
      const c = smoothstep(0.62, 0.7, noise2(u * 26, v * 15)) > 0.5 ? rgb(0.2, 0.1, 0.055) : rgb(0.72, 0.5, 0.31)
      return y < -0.15 ? rgb(0.88, 0.82, 0.74) : mix(c, rgb(0.42, 0.25, 0.16), smoothstep(0.8, 1, y) * 0.6)
    },
  )
  out.push({ geo: cow.build(), size: [0.03, 0.06], count: n(34), pose: 'any', sink: 0.14 })
  // ヒトデ
  const star = new Builder()
  star.surface(
    Math.round(90 * q), Math.round(14 * q),
    (u, v, o) => {
      const a = u * TAU
      const c = Math.pow(0.5 + 0.5 * Math.cos(a * 5), 1.5)
      const R = 0.15 + 0.37 * c
      const ridge = Math.pow(0.5 + 0.5 * Math.cos(a * 5), 5)
      const bump = 0.012 * Math.max(0, Math.sin(v * 44)) * Math.max(0, Math.sin(a * 60))
      const h = 0.13 * (1 - v * v) * (0.35 + 0.65 * Math.max(ridge, 1 - v * 2.4)) + bump
      const bend = 0.1 * v * v * Math.sin(Math.round((a * 5) / TAU) * 2.3)
      o.set(Math.cos(a + bend) * R * v, h, Math.sin(a + bend) * R * v)
    },
    (u, v) => mix(rgb(0.78, 0.3, 0.09), rgb(0.88, 0.6, 0.35), Math.max(0, Math.sin(v * 44)) * Math.max(0, Math.sin(u * TAU * 60)) + 0.35 * v),
    undefined, true,
  )
  out.push({ geo: star.build(), size: [0.1, 0.17], count: n(13), pose: 'flat', sink: 0.02 })
  // カシパン
  const dollar = new Builder()
  dollar.surface(
    Math.round(60 * q), Math.round(14 * q),
    (u, v, o) => {
      const a = u * TAU
      o.set(Math.cos(a) * v * 0.5, 0.075 * Math.pow(1 - v ** 3, 0.6) - 0.004, Math.sin(a) * v * 0.48)
    },
    (u, v) => {
      const p = Math.abs(((u * 5) % 1) - 0.5) * 2
      const edge = Math.abs(p - 0.34 * Math.sin(Math.min(1, v / 0.62) * Math.PI))
      const petal = v < 0.62 && v > 0.05 ? 1 - smoothstep(0.04, 0.12, edge) : 0
      return mix(rgb(0.8, 0.75, 0.66), rgb(0.42, 0.36, 0.3), petal * 0.8)
    },
    undefined, true,
  )
  out.push({ geo: dollar.build(), size: [0.06, 0.09], count: n(16), pose: 'flat', sink: 0.02 })
  // ウニの殻
  const urchin = new Builder()
  urchin.surface(
    Math.round(80 * q), Math.round(26 * q),
    (u, v, o) => {
      const a = u * TAU
      const p = 0.12 + v * (Math.PI - 0.16)
      const bump = 1 + 0.03 * Math.max(0, Math.cos(a * 20)) * Math.max(0, Math.sin(v * 70))
      o.set(Math.cos(a) * Math.sin(p) * 0.5 * bump, Math.cos(p) * 0.28 * bump + 0.24, Math.sin(a) * Math.sin(p) * 0.5 * bump)
    },
    (u, v) => mix(rgb(0.6, 0.48, 0.56), rgb(0.86, 0.8, 0.78), Math.max(0, Math.cos(u * TAU * 10)) * 0.6 + 0.4 * Math.max(0, Math.sin(v * 70))),
    undefined, true,
  )
  out.push({ geo: urchin.build(), size: [0.04, 0.065], count: n(14), pose: 'any', sink: 0.1 })
  // 枝サンゴのかけら
  for (const seed of [3, 8]) {
    const r = rng(seed)
    const c = new Builder()
    const branch = (o: ReturnType<typeof v3>, a: number, e: number, L: number, R: number, lv: number) => {
      const pts = [o]
      for (let i = 1; i <= 6; i++) {
        const last = pts[i - 1]
        pts.push(last.clone().add(v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(L / 6)))
        a += (r() - 0.5) * 0.3
        e += (r() - 0.5) * 0.25
      }
      c.tube(pts, (t) => R * (1 - 0.35 * t) * (t > 0.99 ? 0.25 : 1) * (0.92 + 0.16 * r()), 8, (t) => rgb(0.8, 0.76, 0.69).multiplyScalar(0.8 + 0.22 * r() + 0.05 * t))
      if (lv > 0) for (let i = 0; i < 2 + lv; i++) branch(pts[1 + Math.floor(r() * 5)], a + (r() - 0.5) * 2.4, (r() - 0.5) * 0.9, L * 0.62, R * 0.8, lv - 1)
    }
    branch(v3(-0.45, 0.06, 0), 0, 0, 0.9, 0.065, 1)
    out.push({ geo: c.build(), size: [0.07, 0.16], count: n(34), pose: 'flat', sink: 0.03 })
  }
  return out
}

/** 砕けた貝の小片 */
export function shardGeo(seed: number) {
  const r = rng(seed)
  const b = new Builder()
  const sx = 0.6 + r() * 0.5
  b.surface(3, 3, (u, v, o) => o.set((u - 0.5) * sx * (1 - 0.35 * v), 0.16 * Math.sin(Math.PI * u) * (1 - 0.4 * v), (v - 0.5) * lerp(0.7, 1, Math.sin(u * 5 + seed) ** 2)), (u, v) => rgb(1, 0.97, 0.93).multiplyScalar(0.85 + 0.15 * Math.sin(v * 20 + u)), undefined)
  return b.build()
}
