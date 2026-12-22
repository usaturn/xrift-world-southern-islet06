import type { PalmSpec } from './palm'
import { fbm, heightAt, pointAt, rng, shoreAt } from './shore'

/** 主な浜の向き（中心からの角度）。ここを基準に小物を並べる */
export const BEACH = 1.75

const [sx, sz] = pointAt(BEACH, -8.5)
export const SPAWN = { x: sx, z: sz, yaw: 118 }

export interface Placed {
  x: number
  y: number
  z: number
}
export const on = (th: number, d: number): Placed => {
  const [x, z] = pointAt(th, d)
  return { x, y: heightAt(x, z), z }
}

/** ヤシ: 浜へ乗り出すものを手前に、内陸に林を作る */
export const PALMS: (Placed & { spec: PalmSpec })[] = (() => {
  const r = rng(61)
  const out: (Placed & { spec: PalmSpec })[] = []
  const add = (th: number, d: number, height: number, leanBy: number, lean?: number) => {
    const p = on(th, d)
    const s = shoreAt(p.x, p.z)
    const sea = Math.atan2(s.nz, s.nx)
    out.push({ ...p, spec: { seed: 100 + out.length * 13, height, leanBy, back: out.length >= 7, lean: lean ?? sea + (r() - 0.5) * 0.9 } })
  }
  add(BEACH + 0.34, -9.2, 7.2, 3.4)
  add(BEACH + 0.42, -11.5, 8.8, 1.6)
  add(BEACH - 0.42, -10.4, 6.6, 2.7)
  add(BEACH - 0.5, -12.8, 9.4, 1.2)
  add(BEACH + 0.85, -10.5, 8.0, 2.4)
  add(BEACH + 0.05, -17, 9.2, 0.9)
  add(BEACH - 1.05, -10.8, 7.6, 2.8)
  let tries = 0
  while (out.length < 16 && tries++ < 400) {
    const th = r() * Math.PI * 2
    const d = -11 - r() * 14
    const [x, z] = pointAt(th, d)
    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < 4.6)) continue
    if (Math.hypot(SPAWN.x - x, SPAWN.z - z) < 7) continue
    add(th, d, 6 + r() * 4, 0.6 + r() * 1.8, r() * 6.28)
  }
  return out
})()

/** 植生の濃さ（0..1）。浜では 0、内陸で 1 */
export const vegetation = (x: number, z: number, d: number) => {
  const l = -d + (fbm(x * 0.16 + 9, z * 0.16, 3) - 0.5) * 11
  return Math.min(1, Math.max(0, (l - 11.5) / 6))
}
