import { ConvexHullCollider, CuboidCollider, RigidBody } from '@react-three/rapier'
import { useLoader } from '@react-three/fiber'
import { useXRift } from '@xrift/world-components'
import { useMemo } from 'react'
import {
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  Euler,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Builder, mix, rgb, v3 } from './builder'
import { BEACH, on, PALMS } from './layout'
import { addCoconut, addFallenFrond } from './palm'
import { heightAt, noise2, pointAt, rng } from './shore'
import { shardGeo, shellKinds } from './shells'
import { LOW, patch, SUN } from './shared'

const UP = v3(0, 1, 0)

/** 斜面に沿わせる回転 */
const slopeQ = (x: number, z: number, e = 0.12) =>
  new Quaternion().setFromUnitVectors(
    UP,
    v3(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize(),
  )

/** 満潮線の帯。貝や海藻が集まる位置 */
const wrackLine = (r: () => number, spread: number) => {
  const th = r() < 0.5 ? BEACH + (r() + r() - 1) * 0.85 : r() * Math.PI * 2
  const [x0, z0] = pointAt(th, -6.1)
  const wob = (noise2(x0 * 0.3, z0 * 0.3) - 0.5) * 2.2
  const second = r() < 0.22
  return pointAt(th, (second ? -9.3 : -6.1) - wob + (r() + r() + r() - 1.5) * spread)
}

/** 小物の接地の影。影の解像度では写らない大きさの物を砂になじませる */
function contactShadows(items: { x: number; z: number; s: number }[]) {
  const mat = new ShaderMaterial({
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vP; void main(){ float r = length(vP); gl_FragColor = vec4(.10,.085,.075, .62*pow(max(1.-r,0.), 1.3)); }',
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  })
  const mesh = new InstancedMesh(new CircleGeometry(1, 14), mat, items.length)
  const m = new Matrix4()
  const flat = new Quaternion().setFromAxisAngle(v3(1, 0, 0), -Math.PI / 2)
  const turn = new Quaternion().setFromAxisAngle(UP, -Math.atan2(SUN.z, SUN.x))
  items.forEach(({ x, z, s }, i) => {
    const px = x - SUN.x * s * 0.45
    const pz = z - SUN.z * s * 0.45
    mesh.setMatrixAt(i, m.compose(v3(px, heightAt(px, pz) + 0.0025, pz), slopeQ(x, z).multiply(turn).multiply(flat), v3(s * 1.25, s * 0.9, 1)))
  })
  mesh.computeBoundingSphere()
  return mesh
}

function shells(blobs: { x: number; z: number; s: number }[]) {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.38, side: DoubleSide })
  const r = rng(909)
  const q = new Quaternion()
  const m = new Matrix4()
  const c = new Color()
  const list = shellKinds().map((k) => {
    const mesh = new InstancedMesh(k.geo, mat, k.count)
    k.geo.computeBoundingBox()
    const bb = k.geo.boundingBox!
    for (let i = 0; i < k.count; i++) {
      const [x, z] = r() < 0.2 ? pointAt(BEACH + (r() - 0.5) * 2, -2.5 - r() * 9) : wrackLine(r, 1.1)
      const s = k.size[0] + (k.size[1] - k.size[0]) * r() ** 1.6
      const e =
        k.pose === 'side'
          ? new Euler(Math.PI / 2 + (r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.4)
          : k.pose === 'flat'
            ? new Euler((r() - 0.5) * 0.35 + (r() < 0.16 && k.size[1] < 0.09 ? Math.PI : 0), 0, (r() - 0.5) * 0.35)
            : new Euler((r() - 0.5) * 1.6, 0, (r() - 0.5) * 1.6)
      q.setFromEuler(e)
      // 置いた向きでの最下点を砂に合わせ、少し埋める
      let low = 1e9
      let high = -1e9
      for (let n = 0; n < 8; n++) {
        const p = v3(n & 1 ? bb.max.x : bb.min.x, n & 2 ? bb.max.y : bb.min.y, n & 4 ? bb.max.z : bb.min.z).multiplyScalar(0.86).applyQuaternion(q)
        low = Math.min(low, p.y)
        high = Math.max(high, p.y)
      }
      const y = heightAt(x, z) - (low + (high - low) * k.sink) * s
      q.premultiply(new Quaternion().setFromAxisAngle(UP, r() * 6.28)).premultiply(slopeQ(x, z))
      mesh.setMatrixAt(i, m.compose(v3(x, y, z), q, v3(s, s, s)))
      blobs.push({ x, z, s: s * 0.62 })
      mesh.setColorAt(i, c.setRGB(1.02, 1, 0.95).multiplyScalar(0.8 + r() * 0.28))
    }
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    return mesh
  })
  const per = LOW ? 420 : 1300
  for (const seed of [1, 2, 3]) {
    const mesh = new InstancedMesh(shardGeo(seed), mat, per)
    for (let i = 0; i < per; i++) {
      const [x, z] = r() < 0.14 ? pointAt(r() * 6.28, -1 - r() * 11) : wrackLine(r, 1.2)
      const s = 0.006 + 0.022 * r() ** 3
      q.setFromEuler(new Euler((r() - 0.5) * 0.9 + (r() < 0.3 ? Math.PI : 0), r() * 6.28, (r() - 0.5) * 0.9))
      mesh.setMatrixAt(i, m.compose(v3(x, heightAt(x, z) + s * 0.12, z), q, v3(s, s, s)))
      const t = r()
      c.setRGB(0.88, 0.84, 0.76)
      if (t < 0.22) c.setRGB(0.82, 0.5, 0.42)
      else if (t < 0.4) c.setRGB(0.5, 0.34, 0.24)
      else if (t < 0.46) c.setRGB(0.22, 0.2, 0.22)
      mesh.setColorAt(i, c)
    }
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    list.push(mesh)
  }
  return list
}

/** 打ち上げられた海藻、流木の小枝、ヤシの実、落ち葉 */
function debris(blobs: { x: number; z: number; s: number }[]) {
  const r = rng(414)
  const weed = new Builder()
  const n = LOW ? 150 : 380
  for (let i = 0; i < n; i++) {
    const [x, z] = wrackLine(r, 0.7)
    const strands = 5 + Math.floor(r() * 13)
    const tone = r()
    for (let k = 0; k < strands; k++) {
      let a = r() * 6.28
      let px = x + (r() + r() - 1) * 0.16
      let pz = z + (r() + r() - 1) * 0.16
      const w = 0.0012 + 0.0042 * r() ** 2
      const col = mix(rgb(0.075, 0.045, 0.022), rgb(0.19, 0.145, 0.055), tone * 0.7 + r() * 0.3)
      const base = weed.count
      const L = 0.1 + r() * 0.24
      const lift = 0.004 + r() * 0.028
      const bendy = (r() - 0.5) * 0.7
      for (let j = 0; j <= 11; j++) {
        const t = j / 11
        const y = heightAt(px, pz) + 0.004 + lift * Math.sin(Math.PI * t) * (0.6 + 0.4 * Math.sin(j * 2 + k))
        const wd = w * (1 - 0.6 * t) * (1 + 0.3 * Math.sin(j * 3))
        const s = v3(-Math.sin(a), Math.sin(j * 1.7 + k) * 0.8, Math.cos(a)).normalize()
        const nn = v3(Math.sin(j * 1.7 + k) * 0.5 * Math.sin(a), 1, -Math.sin(j * 1.7 + k) * 0.5 * Math.cos(a)).normalize()
        weed.vert(v3(px, y, pz).addScaledVector(s, -wd), nn, 0, t, col)
        weed.vert(v3(px, y, pz).addScaledVector(s, wd), nn, 1, t, col)
        if (j) {
          const o = base + j * 2
          weed.idx.push(o - 2, o - 1, o, o - 1, o + 1, o)
        }
        a += bendy + (r() - 0.5) * 0.4
        px += (Math.cos(a) * L) / 11
        pz += (Math.sin(a) * L) / 11
      }
    }
  }
  const dry = new Builder()
  // 小枝
  for (let i = 0; i < (LOW ? 50 : 120); i++) {
    const [x, z] = r() < 0.55 ? wrackLine(r, 1) : pointAt(r() * 6.28, -10 - r() * 14)
    let a = r() * 6.28
    const L = 0.08 + r() * 0.35
    const pts = []
    let px = x
    let pz = z
    for (let j = 0; j < 5; j++) {
      pts.push(v3(px, heightAt(px, pz) + 0.006 + r() * 0.012, pz))
      a += (r() - 0.5) * 0.6
      px += (Math.cos(a) * L) / 4
      pz += (Math.sin(a) * L) / 4
    }
    const R = 0.003 + r() * 0.006
    const g = 0.75 + r() * 0.5
    dry.tube(pts, (t) => R * (1 - 0.5 * t), 5, () => rgb(0.44, 0.37, 0.29).multiplyScalar(g))
  }
  // 落ちた葉。ヤシの近くと、スポーンから見える浜に
  for (const [dth, d, a] of [[0.17, -8.6, 2.4], [-0.6, -9.5, 0.6], [0.95, -11, 4.1]])
    addFallenFrond(dry, r, (() => { const p = on(BEACH + dth, d); return v3(p.x, p.y, p.z) })(), a, heightAt)
  for (const p of PALMS.slice(5, 12)) addFallenFrond(dry, r, v3(p.x + (r() - 0.5) * 4, 0, p.z + (r() - 0.5) * 4), r() * 6.28, heightAt)
  // 落ちたヤシの実
  const nut = (x: number, z: number, col: Color) => {
    const s = 0.105 + r() * 0.03
    const tmp = new Builder()
    addCoconut(tmp, v3(), s, col, r() * 6, [0, 0, 0, 0], true)
    const qn = new Quaternion().setFromEuler(new Euler(1.2 + r() * 0.6, r() * 6.28, 0))
    blobs.push({ x, z, s: s * 1.5 })
    const base = dry.count
    for (let i = 0; i < tmp.count; i++) {
      const p = v3(tmp.pos[i * 3], tmp.pos[i * 3 + 1], tmp.pos[i * 3 + 2]).applyQuaternion(qn).add(v3(x, heightAt(x, z) + s * 0.72, z))
      const nr = v3(tmp.nor[i * 3], tmp.nor[i * 3 + 1], tmp.nor[i * 3 + 2]).applyQuaternion(qn)
      dry.vert(p, nr, 0, 0, rgb(tmp.col[i * 3], tmp.col[i * 3 + 1], tmp.col[i * 3 + 2]))
    }
    dry.idx.push(...tmp.idx.map((i) => i + base))
  }
  for (const p of PALMS)
    for (let i = 0; i < 1 + Math.floor(r() * 3); i++) {
      const a = r() * 6.28
      const d = 0.7 + r() * 2.2
      nut(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, r() < 0.7 ? rgb(0.3, 0.2, 0.1) : rgb(0.3, 0.28, 0.07))
    }
  const front = on(BEACH + 0.09, -6.4)
  nut(front.x, front.z, rgb(0.34, 0.23, 0.12))
  return { weed: weed.build(), dry: dry.build() }
}

function useModel(name: string) {
  const { baseUrl } = useXRift()
  return useLoader(GLTFLoader, `${baseUrl}${name}.glb`)
}

interface Put {
  name: string
  pos: [number, number, number]
  rot: [number, number, number]
  s: number
}

export function Strand() {
  const rocks = useModel('rocks')
  const wood = useModel('driftwood')
  const lambis = useModel('lambis')
  const stones = useModel('stones')

  const { inst, deb, contact } = useMemo(() => {
    const blobs = [
      ...[[0.115, -7.3, 0.08], [-0.06, -6.3, 0.1], [0.27, -6, 0.06], [-0.25, -6.6, 0.06]].map(([a, d, s]) => ({ ...on(BEACH + a, d), s })),
      ...[[0.06, -6.9], [-0.2, -5.7], [0.47, -6.2]].map(([a, d]) => ({ ...on(BEACH + a, d), s: 0.1 })),
    ]
    const inst = shells(blobs)
    const deb = debris(blobs)
    return { inst, deb, contact: contactShadows(blobs) }
  }, [])
  const mats = useMemo(
    () => ({
      weed: new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: DoubleSide }),
      dry: new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: DoubleSide }),
    }),
    [],
  )

  const scan = useMemo(() => {
    const find = (g: { scene: { traverse: (f: (o: unknown) => void) => void } }) => {
      const out: Record<string, Mesh> = {}
      g.scene.traverse((o) => {
        if (o instanceof Mesh) out[o.name] = o
      })
      return out
    }
    const src = { ...find(rocks), ...find(wood), ...find(lambis), ...find(stones) }
    // 岩: 波のかかる高さは濡れて黒く、その下に藻が付く
    const wet = new Set<MeshStandardMaterial>()
    for (const n of ['boulder_01', 'boulder_02']) {
      const m = src[n]?.material as MeshStandardMaterial
      if (!m || wet.has(m)) continue
      wet.add(m)
      patch(m, `rock-${n}`, (s) => {
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWr;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvWr = (modelMatrix*vec4(transformed,1.)).xyz;')
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWr; uniform sampler2D uFoam; float rWet;')
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
float nz = texture2D(uFoam, vWr.xz*.4 + vWr.y*.3).b;
rWet = 1. - smoothstep(.42, .72, vWr.y + (nz - .5)*.7);
float alga = 1. - smoothstep(.0, .34, vWr.y + (nz - .5)*.6);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.36,.36,.37), rWet);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045,.06,.018)*(.6+nz), alga*.6);`,
          )
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .24, rWet);')
      })
    }
    const put: Put[] = []
    const r = rng(31)
    const rock = (name: string, dth: number, d: number, s: number, sink: number) => {
      const p = on(BEACH + dth, d)
      put.push({ name, pos: [p.x, p.y - sink, p.z], rot: [(r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.3], s })
    }
    // 右手の磯。波打ち際に半ば沈む
    rock('boulder_01', 0.62, -0.6, 1.15, 0.35)
    rock('boulder_02', 0.7, 1.6, 1.3, 0.3)
    rock('boulder_01', 0.75, -2.6, 0.7, 0.22)
    rock('boulder_02', 0.56, 3.6, 0.9, 0.35)
    rock('boulder_01', 0.67, 4.8, 1.3, 0.6)
    rock('boulder_02', 0.8, -4.6, 0.6, 0.15)
    // 左の遠い浜と裏手
    rock('boulder_01', -1.25, 0.8, 1.6, 0.55)
    rock('boulder_02', -1.36, -1.4, 1.2, 0.25)
    rock('boulder_02', 2.6, 0.5, 1.7, 0.4)
    rock('boulder_01', 2.75, 2.2, 1.4, 0.5)
    rock('boulder_01', 2.45, -13, 1.0, 0.35)

    const lay = (name: string, dth: number, d: number, yaw: number, s: number, up: number, tilt = 0) => {
      const p = on(BEACH + dth, d)
      const q = slopeQ(p.x, p.z, 0.8).multiply(new Quaternion().setFromEuler(new Euler(tilt, yaw, 0)))
      const e = new Euler().setFromQuaternion(q)
      put.push({ name, pos: [p.x, p.y + up, p.z], rot: [e.x, e.y, e.z], s })
    }
    lay('dead_tree_trunk_02', 0.21, -6.6, 0.35, 0.78, -0.03)
    lay('dead_tree_trunk_02', -1.0, -7.6, 1.9, 0.95, -0.05)
    lay('dead_tree_trunk_02', 3.4, -7, 0.4, 0.9, -0.05)
    lay('dry_branches_medium_01_a', -0.14, -6.9, 1.1, 1, 0.02, 0.1)
    lay('dry_branches_medium_01_b', 0.36, -7.3, 2.6, 1, 0.02)
    lay('dry_branches_medium_01_c', -0.3, -9.4, 0.4, 1, 0.02)
    lay('dry_branches_medium_01_a', -0.72, -6.3, 2.9, 1.2, 0.02)
    // クモガイ: 目玉の貝。スポーンの近くに
    lay('lambis_shell', 0.06, -6.9, 0.7, 1.35, 0.004)
    lay('lambis_shell', -0.2, -5.7, 2.2, 1.2, 0.002)
    lay('lambis_shell', 0.47, -6.2, 4.0, 1.3, 0.003)
    const kinds = ['a', 'b', 'c', 'd', 'e']
    for (let i = 0; i < (LOW ? 70 : 190); i++) {
      const [x, z] = i % 3 ? wrackLine(r, 1.4) : pointAt(BEACH + 0.68 + (r() - 0.5) * 0.35, -5 + r() * 7)
      put.push({ name: `namaqualand_stones_01_${kinds[i % 5]}`, pos: [x, heightAt(x, z) - 0.004, z], rot: [r() * 6, r() * 6, r() * 6], s: 0.18 + r() ** 3 * 0.85 })
    }
    // 同じ形はまとめて描く
    const groups = new Map<string, Put[]>()
    for (const p of put) groups.set(p.name, [...(groups.get(p.name) ?? []), p])
    const m = new Matrix4()
    const meshes = [...groups].flatMap(([name, items]) => {
      const s = src[name]
      if (!s) return []
      const im = new InstancedMesh(s.geometry as BufferGeometry, s.material as MeshStandardMaterial, items.length)
      items.forEach((p, i) => im.setMatrixAt(i, m.compose(new Vector3(...p.pos), new Quaternion().setFromEuler(new Euler(...p.rot)), new Vector3(p.s, p.s, p.s))))
      im.castShadow = im.receiveShadow = true
      im.computeBoundingSphere()
      return [im]
    })
    const hull: Record<string, Float32Array> = {}
    for (const n of ['boulder_01', 'boulder_02']) {
      const a = src[n].geometry.getAttribute('position')
      const v: number[] = []
      for (let i = 0; i < a.count; i += 24) v.push(a.getX(i), a.getY(i), a.getZ(i))
      hull[n] = new Float32Array(v)
    }
    return {
      meshes,
      hulls: put.filter((p) => hull[p.name]).map((p) => ({ ...p, v: hull[p.name].map((x) => x * p.s) })),
      logs: put.filter((p) => p.name === 'dead_tree_trunk_02'),
    }
  }, [rocks, wood, lambis, stones])

  return (
    <>
      <primitive object={contact} />
      {inst.map((o) => (
        <primitive key={o.uuid} object={o} />
      ))}
      {scan.meshes.map((o) => (
        <primitive key={o.uuid} object={o} />
      ))}
      <mesh geometry={deb.weed} material={mats.weed} receiveShadow />
      <mesh geometry={deb.dry} material={mats.dry} castShadow receiveShadow />
      <RigidBody type="fixed" colliders={false} friction={0}>
        {scan.hulls.map((h, i) => (
          <ConvexHullCollider key={i} args={[h.v]} position={h.pos} rotation={h.rot} />
        ))}
        {scan.logs.map((h, i) => (
          <CuboidCollider key={i} args={[1.9 * h.s, 0.25 * h.s, 0.22 * h.s]} position={[h.pos[0], h.pos[1] + 0.2, h.pos[2]]} rotation={h.rot} />
        ))}
      </RigidBody>
    </>
  )
}
