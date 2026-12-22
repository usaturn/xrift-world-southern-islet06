/**
 * 海岸の数式。島は中心からの角度 θ ごとに汀線が 1 つある形にして、
 * 汀線からの距離 d（沖が正、陸が負）を地形・波・濡れ・小物の共通の座標にする。
 * 波の式は TypeScript と GLSL の 2 つがあり、同じ値を返すように並べて書く。
 */

export const WAVE_PERIOD = 8.2
export const SWASH_BASE = 0.6
export const SWASH_REACH = 5.2

const TAU = Math.PI * 2
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** 種を固定した乱数（mulberry32） */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const hash = (x: number, y: number) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** 値ノイズ（0..1） */
export function noise2(x: number, y: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  return lerp(
    lerp(hash(xi, yi), hash(xi + 1, yi), u),
    lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u),
    v,
  )
}
export const fbm = (x: number, y: number, oct = 4) => {
  let s = 0
  let a = 0.5
  let n = 0
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y)
    n += a
    x = x * 2.03 + 17.1
    y = y * 2.03 - 9.7
    a *= 0.5
  }
  return s / n
}

/** 中心から汀線までの距離と、その θ についての微分。何十万回も呼ぶので展開して書く */
export const shoreRadius = (th: number) =>
  31 + 3.6 * Math.sin(th + 0.6) + 3.4 * Math.sin(2 * th + 2.1) + 1.7 * Math.sin(3 * th + 0.4) + 0.7 * Math.sin(5 * th + 1.3)
const shoreSlope = (th: number) =>
  3.6 * Math.cos(th + 0.6) + 6.8 * Math.cos(2 * th + 2.1) + 5.1 * Math.cos(3 * th + 0.4) + 3.5 * Math.cos(5 * th + 1.3)

/** 波が届く時刻の、浜に沿ったずれ（周期が単位） */
export const phaseOffset = (th: number) =>
  0.24 * Math.sin(2 * th + 1) + 0.12 * Math.sin(5 * th) + 0.05 * Math.sin(9 * th + 2)

export interface ShorePoint {
  th: number
  d: number
  q: number
  /** 沖へ向かう単位ベクトル */
  nx: number
  nz: number
}

export function shoreAt(x: number, z: number): ShorePoint {
  const r = Math.hypot(x, z)
  let th = Math.atan2(z, x)
  if (th < 0) th += TAU
  const rs = shoreRadius(th)
  const g = shoreSlope(th) / rs
  const k = 1 / Math.hypot(1, g)
  const c = Math.cos(th)
  const s = Math.sin(th)
  return { th, d: (r - rs) * k, q: phaseOffset(th), nx: (c + g * s) * k, nz: (s - g * c) * k }
}

export function pointAt(th: number, d: number): [number, number] {
  const rs = shoreRadius(th)
  const g = shoreSlope(th) / rs
  const r = rs + d * Math.hypot(1, g)
  return [Math.cos(th) * r, Math.sin(th) * r]
}

export function heightAt(x: number, z: number, d = shoreAt(x, z).d) {
  if (d >= 0) {
    const deep = 0.085 * d + 0.0017 * d * d
    const depth = 13 * (1 - Math.exp(-deep / 13))
    const bar = (fbm(x * 0.09 + 3, z * 0.09 + 8, 3) - 0.5) * smoothstep(3, 16, d) * 1.1
    return -depth + bar * Math.min(1, depth * 0.7)
  }
  const l = -d
  const face = 1.2 * (1 - Math.exp((-l * 0.095) / 1.2))
  const dune = smoothstep(9, 23, l) * (0.35 + 1.5 * fbm(x * 0.075, z * 0.075, 3))
  const hum = smoothstep(5.5, 10, l)
  const lumps = (fbm(x * 0.55 + 40, z * 0.55, 3) - 0.5) * 0.16 * hum
  // 浜に沿った緩い尖り（ビーチカスプ）
  const cusp = 0.045 * Math.sin(Math.atan2(z, x) * 34) * smoothstep(0.5, 4, l) * (1 - smoothstep(6, 10, l))
  return face + dune + lumps + cusp
}

/* ---------- 波（TypeScript 版） ---------- */

export const waveAmp = (n: number, th: number) =>
  clamp(
    0.66 + 0.27 * Math.sin(n * 2.399 + Math.sin(n * 1.7) * 1.3) + 0.12 * Math.sin(3 * th + n * 2.1),
    0.25,
    1.08,
  )
export const swashShape = (tau: number) =>
  tau < 0.34 ? 1 - (1 - tau / 0.34) ** 2 : 1 - ((tau - 0.34) / 0.66) ** 1.8

/** 遡上の先端の位置 d（陸側が負）。浜の指状の凹凸は含まない */
export function swashFront(t: number, th: number) {
  const u = t / WAVE_PERIOD + phaseOffset(th)
  const n = Math.floor(u)
  return SWASH_BASE - SWASH_REACH * waveAmp(n, th) * swashShape(u - n)
}

export function seaLevel(d: number, th: number, t: number) {
  const dd = Math.max(d, 0)
  const u = t / WAVE_PERIOD + phaseOffset(th)
  const P = u + Math.log(1 + 0.06 * dd) / (0.06 * 2 * WAVE_PERIOD)
  const n = Math.floor(P + 0.5)
  const x = (P - n) * WAVE_PERIOD * 2 * (1 + 0.06 * dd)
  const A = waveAmp(n, th)
  const db = 8.5 + 3.5 * A + 1.4 * Math.sin(7 * th + n * 1.9)
  const b = 1 - smoothstep(db - 1, db + 7, dd)
  const w = x < 0 ? lerp(2.6, 0.55, b) : lerp(4.2, 2.1, b)
  const a =
    A * 0.66 * (dd > db ? lerp(1, 0.34, smoothstep(db, 48, dd)) : lerp(0.26, 1, smoothstep(0.8, db, dd))) *
    smoothstep(-0.4, 1.6, d)
  return a * (Math.exp(-((x / w) ** 2)) - 0.16)
}

/* ---------- 波（GLSL 版） ---------- */

export const SHORE_GLSL = /* glsl */ `
uniform float uTime;
const float WP = ${WAVE_PERIOD.toFixed(3)};
const float SB = ${SWASH_BASE.toFixed(3)};
const float SR = ${SWASH_REACH.toFixed(3)};
float waveAmp(float n, float th) {
  return clamp(.66 + .27*sin(n*2.399 + sin(n*1.7)*1.3) + .12*sin(3.*th + n*2.1), .25, 1.08);
}
float swashShape(float tau) {
  return tau < .34 ? 1. - (1.-tau/.34)*(1.-tau/.34) : 1. - pow((tau-.34)/.66, 1.8);
}
// 波 n が遡上する距離。指状の凹凸を足す
float swashReach(float n, float th, vec2 p) {
  float lobe = .42*sin(p.x*.83 + p.y*.61 + n*1.3) + .26*sin(p.x*1.9 - p.y*1.55 + n*4.1)
             + .11*sin(p.x*4.3 + p.y*3.7 + n*2.7) + .05*sin(p.x*9.1 - p.y*7.9 + n);
  return SR*waveAmp(n, th) + lobe;
}
// 汀線の揺らぎ。寄せ始めの先端が直線に見えないようにする
float shoreWob(vec2 p) {
  return .30*sin(p.x*.71 + p.y*.93) + .17*sin(p.x*1.9 - p.y*1.4 + 1.) + .08*sin(p.x*4.7 + p.y*5.3);
}
// film: 先端から後ろへの距離[m]（負なら水が無い）  wet: 0..1  res: 引いた後に残る泡の線
void swash(float d, float th, float q, vec2 p, out float film, out float wet, out float res, out float excur, out float tau) {
  float u = uTime/WP + q;
  float n0 = floor(u);
  tau = u - n0;
  wet = 0.; res = 0.;
  float reach0 = swashReach(n0, th, p);
  excur = swashShape(tau)*reach0;
  film = excur - (SB - d);
  if (d > SB) film = max(film, d - SB + .5);
  for (int i = 0; i < 4; i++) {
    float n = n0 - float(i);
    float reach = i == 0 ? reach0 : swashReach(n, th, p);
    float s = (SB - d)/reach;
    if (s < 1.) {
      float tl = .34 + .66*pow(1. - max(s, 0.), .5556);
      float since = (u - n - tl)*WP;
      float seen = i == 0 ? step(tl, tau) : 1.;
      wet = max(wet, seen*exp(-max(since, 0.)/20.)*smoothstep(1., .965, s));
      res = max(res, seen*smoothstep(.93, .985, s)*smoothstep(1.01, .992, s)*exp(-max(since, 0.)/3.5));
    }
  }
  if (film > 0.) wet = 1.;
}
// 沖から寄せて砕ける波。crest: 波頂からの距離（正が沖側）  brk: 砕けた度合い
float seaWave(float d, float q, float th, out float crest, out float brk, out float len) {
  float dd = max(d, 0.);
  float P = uTime/WP + q + log(1. + .06*dd)/(.06*2.*WP);
  float n = floor(P + .5);
  len = WP*2.*(1. + .06*dd);
  crest = (P - n)*len;
  float A = waveAmp(n, th);
  float db = 8.5 + 3.5*A + 1.4*sin(7.*th + n*1.9);
  float b = 1. - smoothstep(db - 1., db + 7., dd);
  brk = 1. - smoothstep(db - 1.6, db + .6, dd);
  float w = crest < 0. ? mix(2.6, .55, b) : mix(4.2, 2.1, b);
  float a = A*.66*(dd > db ? mix(1., .34, smoothstep(db, 48., dd)) : mix(.26, 1., smoothstep(.8, db, dd)));
  a *= smoothstep(-.4, 1.6, d);
  return a*(exp(-crest*crest/(w*w)) - .16);
}
`
