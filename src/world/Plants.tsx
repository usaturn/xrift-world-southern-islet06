import { useMemo } from 'react'
import { DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { Builder, mix, rgb, v3 } from './builder'
import { BEACH, PALMS, SPAWN, vegetation } from './layout'
import { translucent } from './Palms'
import { heightAt, pointAt, rng, shoreAt } from './shore'
import { depthMaterial, LOW, patch, WIND_GLSL } from './shared'

const UP = new Vector3(0, 1, 0)
type W4 = [number, number, number, number]

/** 葉 1 枚。中肋で折れ、先へ反る */
function addLeaf(b: Builder, o: Vector3, dir: Vector3, L: number, w: number, col: ReturnType<typeof rgb>, curl: number, flex: number, ph: number, wide = 0.62) {
  const d = dir.clone()
  const side = v3().crossVectors(dir, UP)
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
  side.normalize()
  const p = o.clone()
  const base = b.count
  const segs = 4
  for (let j = 0; j <= segs; j++) {
    const t = j / segs
    if (j) {
      d.y -= curl / segs
      d.normalize()
      p.addScaledVector(d, L / segs)
    }
    const k = Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.05 + Math.pow(t, wide > 0.5 ? 1.35 : 0.8) * 0.93)), 0.8) * w
    const n = v3().crossVectors(side, d).normalize()
    if (n.y < 0) n.negate()
    const wv: W4 = [0, flex, t * L, ph]
    const c = mix(col.clone().multiplyScalar(1.15), col, t)
    b.vert(p.clone().addScaledVector(side, -k).addScaledVector(n, k * 0.28), n.clone().addScaledVector(side, 0.3).normalize(), 0, t, c, wv)
    b.vert(p.clone(), n, 0.5, t, mix(c, rgb(0.4, 0.45, 0.15), 0.35), wv)
    b.vert(p.clone().addScaledVector(side, k).addScaledVector(n, k * 0.28), n.clone().addScaledVector(side, -0.3).normalize(), 1, t, c, wv)
    if (j) {
      const q = base + j * 3
      b.idx.push(q - 3, q - 2, q, q - 2, q + 1, q, q - 2, q - 1, q + 1, q - 1, q + 2, q + 1)
    }
  }
}

/** クサトベラ: 枝先に艶のある葉を輪のように付ける海辺の低木 */
function buildBush(seed: number) {
  const r = rng(seed)
  const b = new Builder()
  const n = LOW ? 34 : 78
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996
    const e = Math.sqrt((i + 0.5) / n)
    const R = 0.92 * e
    const tip = v3(Math.cos(a) * R, 0.16 + 0.86 * Math.sqrt(Math.max(0, 1 - e * e * 0.96)) * (0.8 + r() * 0.35), Math.sin(a) * R)
    const root = v3(tip.x * 0.18, -0.05, tip.z * 0.18)
    const mid = root.clone().lerp(tip, 0.55).add(v3((r() - 0.5) * 0.14, -0.08, (r() - 0.5) * 0.14))
    b.tube([root, mid, tip], (t) => 0.017 - 0.009 * t, 4, () => rgb(0.3, 0.25, 0.17), (t) => [0, t * 0.6, 0, i])
    const out = v3(tip.x * 0.7, 0.75, tip.z * 0.7).normalize()
    const leaves = 11 + Math.floor(r() * 4)
    for (let k = 0; k < leaves; k++) {
      const la = k * 2.4 + r()
      const spread = 0.25 + 1.0 * (k / leaves)
      const d = v3(Math.cos(la) * spread, 0, Math.sin(la) * spread).add(out).normalize()
      const col = mix(rgb(0.2, 0.33, 0.05), rgb(0.075, 0.175, 0.025), k / leaves).multiplyScalar(0.8 + r() * 0.45)
      if (r() < 0.03) col.set(0.42, 0.36, 0.05)
      addLeaf(b, tip.clone().addScaledVector(out, -0.05 * (k / leaves)), d, 0.13 + r() * 0.06, 0.027 + r() * 0.009, col, 0.5 + r() * 0.6, 0.6, i + k)
    }
    if (r() < 0.25) {
      for (let k = 0; k < 5; k++) {
        const d = v3(Math.cos(k * 0.5 + a), 0.8, Math.sin(k * 0.5 + a)).normalize()
        addLeaf(b, tip.clone().addScaledVector(out, 0.03), d, 0.028, 0.006, rgb(0.85, 0.82, 0.78), 0.8, 0.6, i)
      }
    }
  }
  return b.build()
}

/** 砂を押さえる細葉の草の株 */
function buildTuft(seed: number) {
  const r = rng(seed)
  const b = new Builder()
  const n = LOW ? 20 : 36
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28
    const o = v3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.07 * Math.sqrt(r()))
    const L = 0.28 + r() * 0.42
    const lean = 0.15 + r() * 0.75
    const d = v3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize()
    const side = v3(-Math.sin(a), 0, Math.cos(a))
    const col = r() < 0.22 ? rgb(0.48, 0.39, 0.19) : mix(rgb(0.16, 0.25, 0.05), rgb(0.31, 0.36, 0.1), r())
    const p = o.clone().setY(-0.02)
    const base = b.count
    for (let j = 0; j <= 4; j++) {
      const t = j / 4
      if (j) {
        d.y -= (0.32 + lean * 0.5) / 4
        d.normalize()
        p.addScaledVector(d, L / 4)
      }
      const w = 0.0042 * (1 - 0.85 * t * t)
      const nn = v3().crossVectors(d, side).normalize()
      if (nn.y < 0) nn.negate()
      nn.addScaledVector(UP, 0.6).normalize()
      const c = mix(col.clone().multiplyScalar(0.7), mix(col, rgb(0.5, 0.42, 0.2), 0.4), t)
      const wv: W4 = [0, t * t, t * 0.1, a]
      b.vert(p.clone().addScaledVector(side, -w), nn, 0, t, c, wv)
      b.vert(p.clone().addScaledVector(side, w), nn, 1, t, c, wv)
      if (j) {
        const q = base + j * 2
        b.idx.push(q - 2, q - 1, q, q - 1, q + 1, q)
      }
    }
  }
  return b.build()
}

/** グンバイヒルガオ: 浜へ伸びるつると、切れ込みのある葉、薄紫の花 */
function buildCreepers() {
  const r = rng(77)
  const b = new Builder()
  const vines = LOW ? 45 : 95
  for (let i = 0; i < vines; i++) {
    const near = i < vines * 0.55
    const th = near ? BEACH + (r() - 0.5) * 1.9 : r() * Math.PI * 2
    let [x, z] = pointAt(th, -12.5 - r() * 2.5)
    let a = th + (r() - 0.5) * 1.6
    const n = 9 + Math.floor(r() * 16)
    const pts: Vector3[] = []
    for (let k = 0; k < n; k++) {
      if (shoreAt(x, z).d > -7.4) break
      pts.push(v3(x, heightAt(x, z) + 0.012, z))
      a += (r() - 0.5) * 0.5
      x += Math.cos(a) * 0.2
      z += Math.sin(a) * 0.2
    }
    if (pts.length < 4) continue
    b.tube(pts, () => 0.0045, 4, () => rgb(0.3, 0.2, 0.1), () => [0, 0, 0, 0])
    for (let k = 1; k < pts.length; k++)
      for (let m = 0; m < 2; m++) {
        if (r() < 0.18) continue
        const la = a + (m ? 1 : -1) * (0.7 + r() * 0.8) + (r() - 0.5)
        const h = 0.035 + r() * 0.07
        const o = pts[k].clone().add(v3(Math.cos(la) * 0.05, h, Math.sin(la) * 0.05))
        b.tube([pts[k], o], () => 0.0022, 3, () => rgb(0.3, 0.27, 0.1), (t) => [0, t * 0.12, 0, k])
        const col = mix(rgb(0.13, 0.25, 0.035), rgb(0.24, 0.35, 0.06), r()).multiplyScalar(0.85 + r() * 0.3)
        const L = 0.055 + r() * 0.035
        const s = v3(-Math.sin(la), 0, Math.cos(la))
        const dir = v3(Math.cos(la), 0.1 + r() * 0.35, Math.sin(la))
        // 先の割れた葉を、左右 2 枚の丸い裂片で作る
        for (const q of [-1, 1])
          addLeaf(b, o.clone().addScaledVector(s, q * L * 0.2), dir.clone().addScaledVector(s, q * 0.34).normalize(), L, L * 0.38, col, 0.35, 0.12, k + m, 0.4)
      }
    if (r() < 0.75) {
      const k = 1 + Math.floor(r() * (pts.length - 1))
      const c = pts[k].clone().add(v3(0, 0.1 + r() * 0.04, 0))
      b.tube([pts[k], c], () => 0.002, 3, () => rgb(0.3, 0.3, 0.1), (t) => [0, t * 0.15, 0, k])
      const tilt = new Quaternion().setFromUnitVectors(UP, v3(r() - 0.5, 1.1, r() - 0.5).normalize())
      b.surface(
        15,
        5,
        (u, v, out) => {
          const R = 0.004 + 0.034 * Math.pow(v, 1.8) * (1 + 0.05 * Math.cos(u * 10 * Math.PI))
          out.set(Math.cos(u * 6.2832) * R, 0.036 * v - 0.008 * v ** 6, Math.sin(u * 6.2832) * R).applyQuaternion(tilt).add(c)
        },
        (u, v) => mix(rgb(0.42, 0.08, 0.3), rgb(0.72, 0.36, 0.66), v).multiplyScalar(0.92 + 0.12 * Math.cos(u * 10 * Math.PI)),
        () => [0, 0.15, 0, k],
      )
    }
  }
  return b.build()
}

const PLANT_WIND = /* glsl */ `
vec3 plantWind(vec3 p, vec4 w, vec2 o) {
  float g = gust(o), t = uTime;
  float f = w.y;
  p.xz += vec2(.86,-.51)*f*(.055*g + .025*sin(t*2.1 + o.x*3. + w.w));
  p.y += w.z*.10*sin(t*4.7 + w.w*2.3 + o.x*5.)*g;
  p.x += w.z*.10*sin(t*3.9 + w.w*1.7 + o.y*5.)*g;
  return p;
}`

type Shader = Parameters<Parameters<typeof patch>[2]>[0]
const sway = (s: Shader) => {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>\nattribute vec4 aWind;\n${WIND_GLSL}\n${PLANT_WIND}`)
    .replace(
      '#include <begin_vertex>',
      `vec2 wo = position.xz;
#ifdef USE_INSTANCING
wo = instanceMatrix[3].xz;
#endif
vec3 transformed = plantWind(position, aWind, wo);`,
    )
}

export function Plants() {
  const objs = useMemo(() => {
    const mk = (rough: number, key: string, t: number) =>
      patch(new MeshStandardMaterial({ vertexColors: true, roughness: rough, side: DoubleSide }), key, (s) => {
        sway(s)
        translucent(s, t)
      })
    const glossy = mk(0.36, 'bush', 0.42)
    const matte = mk(0.7, 'grass', 0.5)
    const depth = depthMaterial('plant', sway)
    const m = new Matrix4()
    const q = new Quaternion()
    const place = (seeds: number[], build: (s: number) => ReturnType<typeof buildBush>, mat: MeshStandardMaterial, pts: number[][], shadow: boolean) =>
      seeds.map((seed, i) => {
        const mine = pts.filter((_, k) => k % seeds.length === i)
        const mesh = new InstancedMesh(build(seed), mat, mine.length)
        mine.forEach(([x, z, s, a, sy], k) => {
          q.setFromAxisAngle(UP, a)
          mesh.setMatrixAt(k, m.compose(v3(x, heightAt(x, z) - 0.02, z), q, v3(s, s * sy, s)))
        })
        mesh.castShadow = shadow
        mesh.receiveShadow = true
        mesh.customDepthMaterial = depth
        mesh.computeBoundingSphere()
        return mesh
      })
    const r = rng(5)
    const far = (x: number, z: number, d: number) =>
      Math.hypot(x - SPAWN.x, z - SPAWN.z) > d
    // 低木: 植生の縁に群れさせる
    const bushes: number[][] = []
    for (let i = 0; i < 4000 && bushes.length < (LOW ? 30 : 54); i++) {
      const th = r() * Math.PI * 2
      const [x, z] = pointAt(th, -11 - r() * 11)
      const v = vegetation(x, z, shoreAt(x, z).d)
      if (v < 0.35 || r() > 0.4 + 0.6 * (1 - Math.abs(v - 0.7))) continue
      if (PALMS.some((p) => Math.hypot(p.x - x, p.z - z) < 1) || !far(x, z, 4.5)) continue
      if (bushes.some((b) => Math.hypot(b[0] - x, b[1] - z) < (b[2] + 0.9) * 0.55)) continue
      bushes.push([x, z, 0.75 + r() * 0.85, r() * 6.28, 0.7 + r() * 0.35])
    }
    const tufts: number[][] = []
    for (let i = 0; i < 20000 && tufts.length < (LOW ? 420 : 1300); i++) {
      const [x, z] = pointAt(r() * Math.PI * 2, -9.5 - 20 * Math.sqrt(r()))
      const v = vegetation(x, z, shoreAt(x, z).d)
      if (r() > v * 0.95 + 0.012 || !far(x, z, 2.2)) continue
      tufts.push([x, z, 0.6 + r() * 0.75, r() * 6.28, 0.8 + r() * 0.5])
    }
    return { list: [...place([1, 2, 3], buildBush, glossy, bushes, true), ...place([4, 5, 6], buildTuft, matte, tufts, !LOW)], creepers: buildCreepers(), matte, depth }
  }, [])
  return (
    <>
      {objs.list.map((o) => (
        <primitive key={o.uuid} object={o} />
      ))}
      <mesh geometry={objs.creepers} material={objs.matte} customDepthMaterial={objs.depth} castShadow receiveShadow />
    </>
  )
}
