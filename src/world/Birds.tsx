import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import { DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Euler } from 'three'
import { Builder, mix, rgb, v3 } from './builder'
import { rng, smoothstep } from './shore'
import { LOW, patch, U } from './shared'

/** アジサシ。翼は頂点の x（付け根からの距離）でしならせる */
function tern() {
  const b = new Builder()
  const W = rgb(0.78, 0.79, 0.8)
  const G = rgb(0.42, 0.45, 0.49)
  const K = rgb(0.03, 0.03, 0.035)
  b.surface(14, 16, (u, v, o) => {
    const a = u * Math.PI * 2
    const r = 0.052 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.04 + v * 0.95)), 0.75) * (1 - 0.35 * v)
    o.set(Math.cos(a) * r, Math.sin(a) * r * 0.9, 0.2 - v * 0.42)
  }, (u, v) => (v < 0.25 && Math.sin(u * Math.PI * 2) > 0.1 ? K : Math.sin(u * Math.PI * 2) > 0.2 ? mix(W, G, 0.55) : W))
  b.tube([v3(0, -0.002, 0.185), v3(0, -0.005, 0.25)], (t) => 0.009 * (1 - t) + 0.001, 6, () => rgb(0.6, 0.14, 0.04))
  for (const s of [-1, 1]) {
    b.surface(18, 5, (u, v, o) => {
      const x = 0.03 + u * 0.48
      const chord = 0.125 * (1 - 0.86 * Math.pow(u, 1.7))
      const lead = 0.06 + 0.05 * Math.sin(Math.min(u / 0.42, 1) * Math.PI * 0.5) - 0.2 * Math.pow(Math.max(0, u - 0.38) / 0.62, 1.4)
      o.set(s * x, 0.018 * Math.sin(v * Math.PI) * (1 - u), lead - v * chord)
    }, (u, v) => mix(mix(G, W, v * 0.5), K, smoothstep(0.78, 1, u) * 0.8))
    b.surface(6, 3, (u, v, o) => o.set(s * (0.006 + u * 0.03 + v * 0.018 * (1 - u)), 0.002, -0.2 - u * 0.16 + v * 0.03), () => W)
  }
  return b.build()
}

export function Birds() {
  const { mesh, birds, flap } = useMemo(() => {
    const n = LOW ? 5 : 9
    const g = tern()
    const flap = new InstancedBufferAttribute(new Float32Array(n * 2), 2)
    g.setAttribute('aFlap', flap)
    const mat = patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide }), 'tern', (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aFlap;')
        .replace('#include <begin_vertex>', `vec3 transformed = position;
float wx = max(abs(position.x) - .03, 0.);
float bend = aFlap.x + aFlap.y*wx*2.4;
transformed.y += sin(bend)*wx;
transformed.x = sign(position.x)*(min(abs(position.x), .03) + cos(bend)*wx);`)
    })
    const mesh = new InstancedMesh(g, mat, n)
    mesh.frustumCulled = false
    const r = rng(88)
    const birds = Array.from({ length: n }, (_, i) => ({
      R: 16 + r() * 34, cx: (r() - 0.5) * 34, cz: 12 + (r() - 0.5) * 40, h: 8 + r() * 13, w: (6.5 + r() * 2) * (i % 4 ? 1 : -1), p: r() * 6.28, f: 2.4 + r() * 0.7, s: 1 + r() * 0.25,
    }))
    return { mesh, birds, flap }
  }, [])
  const m = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), e: new Euler(), p: v3(), s: v3() }), [])
  useFrame(() => {
    const t = U.uTime.value
    birds.forEach((b, i) => {
      const R = b.R * (1 + 0.25 * Math.sin(t * 0.05 + b.p * 3))
      const a = (b.w / b.R) * t + b.p
      // 羽ばたきと滑空を交互に
      const beat = smoothstep(-0.25, 0.35, Math.sin(t * 0.55 + b.p * 5))
      const ph = t * b.f * 6.28 + b.p
      flap.setXY(i, 0.12 + beat * 0.55 * Math.sin(ph), -0.12 + beat * 0.5 * Math.sin(ph - 1.1))
      m.p.set(b.cx + Math.cos(a) * R, b.h + 1.3 * Math.sin(t * 0.31 + b.p) - beat * 0.03 * Math.sin(ph), b.cz + Math.sin(a) * R * 0.8)
      const dir = Math.sign(b.w)
      const yaw = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * 0.8 * dir)
      m.q.setFromEuler(m.e.set(-0.04 * Math.cos(t * 0.31 + b.p), yaw, dir * (0.32 + 0.08 * Math.sin(t * 0.7 + b.p)), 'YXZ'))
      mesh.setMatrixAt(i, m.m.compose(m.p, m.q, m.s.setScalar(b.s)))
    })
    flap.needsUpdate = true
    mesh.instanceMatrix.needsUpdate = true
  })
  return <primitive object={mesh} />
}
