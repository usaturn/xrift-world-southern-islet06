import { Color, Quaternion, Vector3 } from 'three'
import { Builder, mix, rgb, v3 } from './builder'
import { lerp, noise2, rng, smoothstep } from './shore'
import { LOW } from './shared'

const UP = v3(0, 1, 0)

export interface PalmSpec {
  seed: number
  height: number
  /** 傾く向き[rad]と量[m] */
  lean: number
  leanBy: number
  /** 浜から離れた林。小葉を減らして幅を広げる */
  back?: boolean
}

/** 幹の中心線。根元から傾いて、上で立ち上がる */
export function trunkPath({ height, lean, leanBy, seed }: PalmSpec, n: number) {
  const r = rng(seed * 7 + 1)
  const sway = (r() - 0.5) * 0.5
  const side = lean + Math.PI / 2
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const l = leanBy * (1.35 * t - 0.35 * t * t * t)
    const s = sway * Math.sin(t * Math.PI * 1.3) * (leanBy * 0.3 + 0.2)
    return v3(
      Math.cos(lean) * l + Math.cos(side) * s,
      t * height - 0.25,
      Math.sin(lean) * l + Math.sin(side) * s,
    )
  })
}

export function buildPalm(spec: PalmSpec) {
  const r = rng(spec.seed)
  const { height } = spec
  const trunk = new Builder()
  const leaf = new Builder()
  const phase = r() * 6.28

  // ---- 幹 ----
  const scar = 0.105
  const steps = Math.round((height / scar) * (LOW ? 2 : 4))
  const path = trunkPath(spec, steps)
  const jitter = Array.from({ length: 400 }, () => r())
  trunk.tube(
    path,
    (t) => {
      const y = t * height
      const k = (y / scar) % 1
      const id = Math.floor(y / scar)
      // 葉の落ちた跡の輪。上端が張り出し、すぐ下がくびれる
      const ring = (k > 0.78 ? smoothstep(0.78, 0.95, k) : -0.25 * k) * (0.05 + 0.05 * jitter[id % 400])
      const base = lerp(0.168, 0.108, Math.pow(t, 0.7)) + 0.17 * Math.exp(-y / 0.34) + 0.02 * Math.exp(-y / 1.4)
      const neck = 0.03 * smoothstep(0.95, 1, t)
      return (base + neck) * (1 + ring)
    },
    LOW ? 10 : 16,
    (t, a) => {
      const y = t * height
      const id = Math.floor(y / scar)
      const n = 0.82 + 0.28 * jitter[(id * 3) % 400] + 0.06 * Math.sin(a * 3 + id)
      const dark = 1 - 0.35 * Math.exp(-y / 0.5)
      return mix(rgb(0.74, 0.67, 0.57), rgb(0.62, 0.55, 0.42), smoothstep(0.8, 1, t)).multiplyScalar(n * dark)
    },
    (t) => [t, 0, 0, phase],
    0.55,
  )
  // 根元に張り出す細い根
  for (let i = 0; i < 34; i++) {
    const a = r() * 6.28
    const h = r() * 0.09
    const len = 0.09 + r() * 0.13
    const o = v3(Math.cos(a), 0, Math.sin(a))
    trunk.tube(
      [
        path[0].clone().addScaledVector(o, 0.22).setY(h),
        path[0].clone().addScaledVector(o, 0.27 + len * 0.3).setY(h * 0.35),
        path[0].clone().addScaledVector(o, 0.32 + len).setY(-0.06),
      ],
      (t) => 0.014 * (1 - t * 0.4),
      4,
      () => rgb(0.5, 0.42, 0.32),
      () => [0, 0, 0, phase],
    )
  }

  // ---- 樹冠 ----
  const top = path[path.length - 1]
  const axis = top.clone().sub(path[path.length - 6]).normalize()
  const tilt = new Quaternion().setFromUnitVectors(UP, axis.lerp(UP, 0.4).normalize())
  // 葉の付け根の繊維と新芽
  leaf.tube(
    [0, 0.12, 0.3, 0.55, 0.95].map((h) => top.clone().addScaledVector(axis, h - 0.12)),
    (t) => [0.15, 0.17, 0.13, 0.06, 0.012][Math.round(t * 4)],
    9,
    (t) => mix(rgb(0.25, 0.17, 0.09), rgb(0.35, 0.42, 0.14), t * 1.3),
    () => [1, 0, 0, phase],
  )

  const fronds = 25 + Math.floor(r() * 5)
  const dead = 3 + Math.floor(r() * 3)
  const total = fronds + dead
  const sparse = LOW || spec.back
  const pairs = LOW ? 40 : spec.back ? 54 : 88
  const GREEN = rgb(0.105, 0.19, 0.028)
  const YOUNG = rgb(0.21, 0.31, 0.055)
  const YELLOW = rgb(0.36, 0.33, 0.07)
  const BROWN = rgb(0.3, 0.195, 0.095)
  const TIP = rgb(0.34, 0.27, 0.12)
  const q = new Quaternion()

  for (let f = 0; f < total; f++) {
    const age = f / (fronds - 1)
    const isDead = f >= fronds
    const az = f * 2.39996 + (r() - 0.5) * 0.35
    const elev = isDead ? -0.95 - r() * 0.4 : lerp(1.38, -0.42, Math.pow(age, 0.85)) + (r() - 0.5) * 0.16
    const len = (isDead ? 2.7 : lerp(2.6, 4.5, smoothstep(0, 0.35, age))) * (0.9 + r() * 0.2)
    const bend = isDead ? 0.5 : lerp(0.75, 1.25, age) + r() * 0.25
    const twist = (r() - 0.5) * 0.9
    const curl = (r() - 0.5) * 0.35
    const seg = LOW ? 9 : 14
    const fp = phase + r() * 6.28
    const tone = 0.86 + r() * 0.28
    const pts: Vector3[] = [top.clone().add(v3(Math.cos(az) * 0.09, 0.06 - age * 0.16, Math.sin(az) * 0.09))]
    const dirs: Vector3[] = []
    for (let i = 0; i <= seg; i++) {
      const s = i / seg
      const pitch = Math.max(elev - bend * Math.pow(s, 1.35), -1.5)
      const a = az + curl * s
      const d = v3(Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch)).applyQuaternion(tilt)
      dirs.push(d)
      if (i < seg) pts.push(pts[i].clone().addScaledVector(d, len / seg))
    }
    const frondCol = isDead
      ? BROWN
      : mix(mix(YOUNG, GREEN, smoothstep(0, 0.3, age)), YELLOW, smoothstep(0.8, 1.02, age) * 0.6)
    // 葉柄
    leaf.tube(
      pts,
      (s) => lerp(0.034, 0.004, Math.pow(s, 0.75)) + 0.03 * Math.exp(-s * 16),
      5,
      (s) => mix(isDead ? BROWN : rgb(0.33, 0.36, 0.1), frondCol, s * 0.8),
      (s) => [1, s, 0, fp],
      1,
      0.6,
    )
    // 小葉
    const at = (s: number, out: Vector3, dir: Vector3) => {
      const k = Math.min(s * seg, seg - 1e-4)
      const i = Math.floor(k)
      out.copy(pts[i]).lerp(pts[i + 1], k - i)
      dir.copy(dirs[i]).lerp(dirs[i + 1], k - i).normalize()
    }
    const o = v3()
    const dir = v3()
    for (let i = 0; i < pairs; i++) {
      const s0 = 0.13 + 0.87 * (i / (pairs - 1))
      for (const sd of [-1, 1]) {
        if (r() < (isDead ? 0.3 : 0.02 + 0.07 * age)) continue // 抜けた葉
        const s = Math.min(1, s0 + (r() - 0.5) * 0.006)
        at(s, o, dir)
        const side = v3().crossVectors(dir, UP).normalize()
        q.setFromAxisAngle(dir, twist * s)
        side.applyQuaternion(q)
        const up = v3().crossVectors(side, dir).normalize()
        const L = (0.32 + 0.62 * Math.sin(Math.PI * Math.pow(Math.min(s, 1), 0.62) * 0.94)) * (0.92 + r() * 0.16) * (isDead ? 0.75 : 1)
        const fwd = lerp(0.35, 1.5, Math.pow(s, 1.6)) + (r() - 0.5) * 0.12
        const d0 = side
          .clone()
          .multiplyScalar(sd)
          .addScaledVector(dir, fwd)
          .addScaledVector(up, isDead ? -0.4 : 0.42 - 0.25 * age + (r() - 0.5) * 0.2)
          .normalize()
        const wBase = (sparse ? 0.043 : 0.026) * (0.85 + r() * 0.3) * (0.75 + 0.35 * Math.sin(Math.PI * s))
        const droop = (isDead ? 2.4 : 0.75 + 0.85 * age) * (0.8 + r() * 0.5)
        const torn = r() < 0.06 ? 0.55 + r() * 0.3 : 1
        const segs = LOW ? 2 : 3
        const c0 = frondCol.clone().multiplyScalar(tone * (0.84 + r() * 0.32))
        const p = o.clone()
        const d = d0.clone()
        const base = leaf.count
        const lp = fp + s * 5 + sd + r()
        for (let j = 0; j <= segs; j++) {
          const t = j / segs
          if (j > 0) {
            d.y -= (droop * L) / segs * (0.4 + t)
            d.normalize()
            p.addScaledVector(d, (L * torn) / segs)
          }
          const w = wBase * (j === 0 ? 0.5 : j === segs ? 0.06 : 1 - 0.55 * t * t)
          const across = v3().crossVectors(d, up).normalize()
          // 面が主に上を向くようにした法線を少し丸めて、光の当たり方に幅を持たせる
          const n = v3().crossVectors(across, d).normalize()
          if (n.y < 0) n.negate()
          const col = mix(c0, isDead ? BROWN : TIP, isDead ? 0.3 : Math.pow(t, 5) * (0.35 + age * 0.6))
          const wv: [number, number, number, number] = [1, s, t * L, lp]
          const n1 = n.clone().addScaledVector(across, -0.35).normalize()
          const n2 = n.clone().addScaledVector(across, 0.35).normalize()
          leaf.vert(p.clone().addScaledVector(across, -w), n1, 0, t, col, wv)
          leaf.vert(p.clone().addScaledVector(across, w), n2, 1, t, col, wv)
          if (j > 0) {
            const k = base + j * 2
            leaf.idx.push(k - 2, k - 1, k, k - 1, k + 1, k)
          }
        }
      }
    }
  }

  // ---- 実と花穂 ----
  const nuts = 6 + Math.floor(r() * 7)
  for (let i = 0; i < nuts; i++) {
    const a = i * 2.4 + r() * 0.6
    const rad = 0.24 + r() * 0.13
    const c = top.clone().add(v3(Math.cos(a) * rad, -0.14 - r() * 0.24, Math.sin(a) * rad))
    leaf.tube(
      [top.clone().add(v3(0, 0.02, 0)), top.clone().lerp(c, 0.6).add(v3(0, 0.09, 0)), c.clone().add(v3(0, 0.1, 0))],
      () => 0.011,
      4,
      () => rgb(0.36, 0.28, 0.1),
      () => [1, 0, 0, phase],
    )
    addCoconut(leaf, c, 0.115 + r() * 0.025, r() < 0.65 ? mix(rgb(0.2, 0.27, 0.05), rgb(0.42, 0.32, 0.08), r()) : rgb(0.3, 0.19, 0.09), r() * 6, [1, 0, 0, phase])
  }
  return { trunk: trunk.build(), leaf: leaf.build() }
}

/** 三つの稜を持つ、縦に長い実 */
export function addCoconut(b: Builder, c: Vector3, size: number, col: Color, rot: number, wind: [number, number, number, number], fine = false) {
  b.surface(
    fine ? 40 : 14,
    fine ? 26 : 9,
    (u, v, out) => {
      const a = u * Math.PI * 2
      const ph = v * Math.PI
      const R = Math.sin(ph) * (1 + 0.07 * Math.cos(3 * a + rot) + (fine ? 0.012 * noise2(u * 60, v * 5) : 0)) * size
      out.set(Math.cos(a) * R, Math.cos(ph) * size * 1.22 + (v < 0.12 ? -0.01 : 0), Math.sin(a) * R).add(c)
    },
    (u, v) => mix(rgb(0.24, 0.17, 0.08), col, smoothstep(0.03, 0.16, v)).multiplyScalar(fine ? 0.6 + 0.65 * noise2(u * 90, v * 6) * (0.6 + 0.8 * noise2(u * 9, v * 7)) : 0.88 + 0.2 * Math.sin(u * 40 + v * 7) ** 2),
    () => wind,
  )
}

/** 揺れの式。aWind = (幹の高さ, 葉柄に沿った位置, 小葉の根元からの長さ, 位相) */
export const PALM_WIND = /* glsl */ `
vec3 palmWind(vec3 p, vec4 w, vec2 origin) {
  float g = gust(origin), t = uTime;
  vec2 wd = vec2(.86, -.51);
  float h = w.x*w.x;
  p.xz += wd*h*(.10*g + .045*sin(t*.83 + origin.x*.7));
  float f = w.y*sqrt(max(w.y, 0.));
  p.y += f*(.16*sin(t*1.25 + w.w) + .07*sin(t*2.3 + w.w*1.7))*(.4 + g);
  p.xz += wd*f*(.34*g + .13*sin(t*1.7 + w.w*1.3));
  p.xz += vec2(-wd.y, wd.x)*f*.16*sin(t*1.05 + w.w*2.1)*g;
  p.y += w.z*(.085*sin(t*4.1 + w.w*2.) + .05*sin(t*7.3 + w.w*5.))*g;
  p.xz += wd*w.z*.14*(g + .5*sin(t*5.3 + w.w*3.));
  return p;
}
`

/** 浜に落ちて乾いた葉 */
export function addFallenFrond(b: Builder, r: () => number, o: Vector3, az: number, ground: (x: number, z: number) => number) {
  const len = 2.6 + r() * 1.2
  const seg = 12
  const curl = (r() - 0.5) * 0.7
  const pts: Vector3[] = []
  let x = o.x
  let z = o.z
  for (let i = 0; i <= seg; i++) {
    const s = i / seg
    pts.push(v3(x, ground(x, z) + 0.02 + 0.16 * Math.sin(Math.PI * s) ** 2, z))
    x += (Math.cos(az + curl * s) * len) / seg
    z += (Math.sin(az + curl * s) * len) / seg
  }
  const BROWN = rgb(0.42, 0.29, 0.16)
  b.tube(pts, (s) => lerp(0.034, 0.005, s) + 0.035 * Math.exp(-s * 14), 6, () => BROWN, () => [0, 0, 0, 0], 1, 0.55)
  const n = LOW ? 34 : 64
  for (let i = 0; i < n; i++)
    for (const sd of [-1, 1]) {
      if (r() < 0.12) continue
      const s = 0.14 + 0.85 * (i / n)
      const k = Math.min(s * seg, seg - 1e-3)
      const j = Math.floor(k)
      const p = pts[j].clone().lerp(pts[j + 1], k - j)
      const d = pts[j + 1].clone().sub(pts[j]).normalize()
      const side = v3(-d.z * sd, 0, d.x * sd)
      const dir = side.addScaledVector(d, 0.5 + s + (r() - 0.5) * 0.5).normalize()
      const L = (0.25 + 0.42 * Math.sin(Math.PI * s ** 0.7)) * (0.7 + r() * 0.4)
      const col = BROWN.clone().multiplyScalar(0.7 + r() * 0.6)
      const base = b.count
      const lift = r() * 0.07
      for (let m = 0; m <= 3; m++) {
        const t = m / 3
        const c = p.clone().addScaledVector(dir, L * t)
        c.y = lerp(p.y, ground(c.x, c.z) + 0.006 + lift * Math.sin(t * 5 + i), Math.min(1, t * 1.6))
        const a = v3(-dir.z, (r() - 0.5) * 0.9, dir.x).normalize()
        const w = 0.014 * (1 - 0.8 * t * t)
        const nrm = v3().crossVectors(dir, a).normalize()
        if (nrm.y < 0) nrm.negate()
        b.vert(c.clone().addScaledVector(a, -w), nrm, 0, t, col)
        b.vert(c.clone().addScaledVector(a, w), nrm, 1, t, col)
        if (m) b.idx.push(base + m * 2 - 2, base + m * 2 - 1, base + m * 2, base + m * 2 - 1, base + m * 2 + 1, base + m * 2)
      }
    }
}
