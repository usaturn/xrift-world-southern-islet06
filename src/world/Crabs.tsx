import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import {
  Bone,
  CircleGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  ShaderMaterial,
  Skeleton,
  SkinnedMesh,
  Sphere,
  SphereGeometry,
  Vector3,
} from 'three'
import { rgb, v3 } from './builder'
import { aim, BONES, buildCrab, L1, L2, LOOKS } from './crab'
import { BEACH } from './layout'
import { heightAt, pointAt, rng, shoreAt, smoothstep, swashFront } from './shore'
import { LOW, U } from './shared'

const UP = v3(0, 1, 0)
/** 体の高さ[m]（等倍のとき） */
const STAND = 0.03

const HOMES: [number, number][] = [
  [0.03, -5.3], [0.2, -4.7], [-0.16, -7.4], [0.36, -5.2], [-0.33, -5.0], [0.55, -6.6], [-0.7, -5.4], [1.1, -5.6], [2.4, -5.5],
]

interface Crab {
  root: Group
  bones: Bone[]
  size: number
  x: number
  z: number
  home: { x: number; z: number }
  /** 体の前の向き。走るのは横向き */
  yaw: number
  vel: number
  target: number
  dir: number
  mode: 'feed' | 'walk' | 'flee' | 'hide'
  until: number
  sink: number
  gait: number
  phase: number
  big: number
  r: () => number
}

function burrows(homes: { x: number; z: number }[]) {
  const g = new Group()
  const hole = new ShaderMaterial({
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vP; void main(){ float r = length(vP); float e = r + .05*sin(atan(vP.y,vP.x)*5.); gl_FragColor = vec4(mix(vec3(.02,.015,.01), vec3(.22,.17,.11), smoothstep(.45,1.,e)), smoothstep(1., .72, e)); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
  })
  const disc = new CircleGeometry(1, 20)
  const pellets = new InstancedMesh(new SphereGeometry(1, 8, 6), new MeshStandardMaterial({ color: rgb(0.46, 0.375, 0.26), roughness: 1 }), homes.length * 90)
  const r = rng(12)
  const m = new Matrix4()
  let k = 0
  for (const h of homes) {
    const y = heightAt(h.x, h.z)
    const e = 0.08
    const n = v3(heightAt(h.x - e, h.z) - heightAt(h.x + e, h.z), 2 * e, heightAt(h.x, h.z - e) - heightAt(h.x, h.z + e)).normalize()
    const d = new Mesh(disc, hole)
    d.position.set(h.x, y + 0.004, h.z)
    d.quaternion.setFromUnitVectors(v3(0, 0, 1), n)
    d.scale.setScalar(0.042)
    g.add(d)
    const fan = r() * 6.28
    for (let i = 0; i < 90; i++) {
      // 掘り出した砂粒は片側に扇形に散る
      const a = fan + (r() + r() - 1) * 1.5
      const R = 0.055 + 0.3 * r() ** 1.5
      const x = h.x + Math.cos(a) * R
      const z = h.z + Math.sin(a) * R
      const s = 0.003 + r() * 0.0045
      pellets.setMatrixAt(k++, m.makeScale(s, s * 0.85, s).setPosition(x, heightAt(x, z) + s * 0.5, z))
    }
  }
  pellets.receiveShadow = true
  pellets.castShadow = true
  pellets.computeBoundingSphere()
  g.add(pellets)
  return g
}

export function Crabs() {
  const { crabs, holes } = useMemo(() => {
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42 })
    const homes = HOMES.slice(0, LOW ? 6 : 9).map(([a, d]) => {
      const [x, z] = pointAt(BEACH + a, d)
      return { x, z }
    })
    const shade = new ShaderMaterial({
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy/.062; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 vP; void main(){ gl_FragColor = vec4(.10,.085,.075, .5*pow(max(1.-length(vP),0.), .9)); }',
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    })
    const crabs = homes.map((home, i): Crab => {
      const r = rng(700 + i * 31)
      const big = r() < 0.5 ? -1 : 1
      const geo = buildCrab(LOOKS[i % 3], big)
      const bones = Array.from({ length: BONES }, () => {
        const b = new Bone()
        b.matrixAutoUpdate = false
        return b
      })
      const mesh = new SkinnedMesh(geo, mat)
      bones.forEach((b) => mesh.add(b))
      mesh.bind(new Skeleton(bones, bones.map(() => new Matrix4())), new Matrix4())
      mesh.boundingSphere = new Sphere(v3(), 0.16)
      mesh.castShadow = mesh.receiveShadow = true
      const root = new Group()
      root.add(mesh)
      const under = new Mesh(new CircleGeometry(0.062, 20), shade)
      under.rotation.x = -Math.PI / 2
      under.position.y = 0.003
      root.add(under)
      const size = 1.05 + r() * 0.5
      root.scale.setScalar(size)
      const a = r() * 6.28
      return {
        root, bones, size, home, big, r,
        x: home.x + Math.cos(a) * (0.25 + r() * 0.5), z: home.z + Math.sin(a) * (0.25 + r() * 0.5),
        yaw: r() * 6.28, vel: 0, target: 0, dir: 1, mode: 'feed', until: r() * 4, sink: 0, gait: r(), phase: r() * 10,
      }
    })
    return { crabs, holes: burrows(homes) }
  }, [])

  const t = useMemo(
    () => ({ cam: v3(), n: v3(), q: new Quaternion(), q2: new Quaternion(), H: v3(), F: v3(), K: v3(), A: v3(), B: v3(), C: v3(), out: v3(), m: new Matrix4() }),
    [],
  )

  useFrame(({ camera }, dt0) => {
    const dt = Math.min(dt0, 0.05)
    const time = U.uTime.value
    camera.getWorldPosition(t.cam)
    for (const c of crabs) {
      think(c, t.cam, time)
      // ---- 移動: 体の横（X 軸）へ走る ----
      c.vel += (c.target - c.vel) * Math.min(1, dt * 9)
      const vx = Math.cos(c.yaw) * c.vel * c.dir
      const vz = -Math.sin(c.yaw) * c.vel * c.dir
      c.x += vx * dt
      c.z += vz * dt
      c.sink += ((c.mode === 'hide' ? 1 : 0) - c.sink) * Math.min(1, dt * 5)
      const far = Math.hypot(t.cam.x - c.x, t.cam.z - c.z)
      c.root.visible = far < 45 && c.sink < 0.97
      if (!c.root.visible) continue

      const y = heightAt(c.x, c.z)
      const e = 0.05
      t.n.set(heightAt(c.x - e, c.z) - heightAt(c.x + e, c.z), 2 * e, heightAt(c.x, c.z - e) - heightAt(c.x, c.z + e)).normalize()
      c.root.position.set(c.x, y - c.sink * 0.1, c.z)
      c.root.quaternion.setFromUnitVectors(UP, t.n).multiply(t.q.setFromAxisAngle(UP, c.yaw))
      pose(c, time, dt)
    }
  })

  /** 行動を決める。食べる・歩く・逃げる・巣穴に隠れる */
  function think(c: Crab, cam: Vector3, time: number) {
    const now = performance.now() / 1000
    const px = cam.x - c.x
    const pz = cam.z - c.z
    const near = Math.hypot(px, pz)
    const hx = c.home.x - c.x
    const hz = c.home.z - c.z
    const toHome = Math.hypot(hx, hz)
    const p = shoreAt(c.x, c.z)
    const water = swashFront(time + 0.7, p.th) < p.d + 0.55
    const head = (x: number, z: number, turn: number) => {
      // 進む向きに体の横を合わせる。近い側の横を使う
      const want = Math.atan2(-z, x)
      let d = Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw))
      c.dir = 1
      if (Math.abs(d) > Math.PI / 2) {
        c.dir = -1
        d = Math.atan2(Math.sin(want + Math.PI - c.yaw), Math.cos(want + Math.PI - c.yaw))
      }
      c.yaw += d * turn
    }
    const homeNear = Math.hypot(cam.x - c.home.x, cam.z - c.home.z)
    if (c.mode === 'hide') {
      c.target = 0
      if (homeNear > 2.6 && now > c.until) {
        c.mode = 'feed'
        c.until = now + 3
      }
      return
    }
    if (near < 1.9 || (c.mode === 'flee' && near < 3)) {
      c.mode = 'flee'
      c.until = now + 0.8
      if (toHome < 0.06) {
        c.x = c.home.x
        c.z = c.home.z
        c.mode = 'hide'
        c.until = now + 5 + c.r() * 5
        return
      }
      // 巣穴へ。人が間にいるときは離れる向きへ
      const block = (px * hx + pz * hz) / (near * toHome + 1e-6) > 0.6 && near < toHome
      head(block ? -px : hx, block ? -pz : hz, 0.25)
      c.target = Math.min(1.25, 0.35 + toHome * 3)
      return
    }
    if (water) {
      head(-p.nx, -p.nz, 0.2)
      c.target = 0.75
      c.mode = 'walk'
      c.until = now + 0.5
      return
    }
    if (now < c.until) {
      if (c.mode === 'walk' && toHome > 1.7) head(hx, hz, 0.06)
      return
    }
    if (c.mode === 'walk' || c.mode === 'flee') {
      c.mode = 'feed'
      c.target = 0
      c.until = now + 1.5 + c.r() * 6
    } else {
      c.mode = 'walk'
      const a = toHome > 1.2 ? Math.atan2(hz, hx) + (c.r() - 0.5) : c.r() * 6.28
      head(Math.cos(a), Math.sin(a), 1 - 0.55 * c.r())
      c.target = c.r() < 0.3 ? 0.4 + c.r() * 0.35 : 0.05 + c.r() * 0.09
      c.until = now + 0.4 + c.r() * 1.5
    }
  }

  function pose(c: Crab, time: number, dt: number) {
    const v = c.vel / c.size
    const run = smoothstep(0.1, 0.6, v)
    const freq = v < 0.004 ? 0 : 1.3 + v * 7.5
    c.gait = (c.gait + freq * dt) % 1
    const s = time + c.phase
    const bob = Math.sin(c.gait * Math.PI * 4) * 0.0012 * smoothstep(0.02, 0.2, v)
    const breathe = 0.0005 * Math.sin(s * 2.2)
    const h = STAND + bob + breathe + run * 0.004 - (c.mode === 'feed' ? 0.004 : 0)
    // 胴
    t.q2.setFromAxisAngle(t.A.set(1, 0, 0), c.mode === 'feed' ? 0.1 + 0.02 * Math.sin(s * 5) : -0.05)
    t.m.makeRotationFromQuaternion(t.q2).setPosition(0, h, 0)
    c.bones[0].matrix.copy(t.m)

    const stride = v < 0.004 ? 0 : (v / freq) * 0.6
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1
      const j = i % 4
      const k = j === 3 ? 0.84 : j === 0 ? 0.93 : 1
      const z0 = 0.0125 - j * 0.0095
      t.H.set(side * (0.0285 - Math.abs(j - 1.4) * 0.0015), -0.004, z0).applyMatrix4(t.m)
      // 対角の脚を交互に出す
      const ph = (c.gait + (j % 2) * 0.5 + (side > 0 ? 0.5 : 0) + j * 0.06) % 1
      const stance = 0.6
      let off = 0
      let lift = 0
      if (stride > 0) {
        if (ph < stance) off = 0.5 - ph / stance
        else {
          const w = (ph - stance) / (1 - stance)
          off = -0.5 + w
          lift = Math.sin(w * Math.PI) * (0.009 + 0.008 * run)
        }
      }
      const jit = 0.0025 * Math.sin(i * 7.3 + c.phase)
      t.F.set(side * (0.068 + jit) + off * stride * c.dir, lift, z0 * 2.7 + (j - 1.5) * -0.006 + jit)
      const l1 = L1 * k
      const l2 = L2 * k
      t.A.subVectors(t.F, t.H)
      let D = t.A.length()
      const max = (l1 + l2) * 0.985
      if (D > max) {
        t.A.multiplyScalar(max / D)
        D = max
        t.F.addVectors(t.H, t.A)
      }
      // 2 節の逆運動学。膝を上へ張り出す
      const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D)
      const up = Math.sqrt(Math.max(l1 * l1 - x * x, 0))
      t.B.copy(t.A).normalize()
      t.out.copy(UP).addScaledVector(t.B, -t.B.y).normalize()
      t.K.copy(t.H).addScaledVector(t.B, x).addScaledVector(t.out, up)
      aim(c.bones[1 + i * 2].matrix, t.H, t.K, t.out)
      aim(c.bones[2 + i * 2].matrix, t.K, t.F, t.out)
    }
    // はさみ。食べるときは左右交互に砂を口へ運ぶ
    for (let n = 0; n < 2; n++) {
      const side = n ? 1 : -1
      const k = side === c.big ? 1.28 : 0.86
      const cyc = Math.max(0, Math.sin(s * 3.4 + (n ? Math.PI : 0)))
      const eat = c.mode === 'feed' ? Math.pow(cyc, 0.7) * (Math.sin(s * 0.45) > -0.5 ? 1 : 0) : 0
      const threat = c.mode === 'flee' ? 1 : 0
      t.H.set(side * 0.023, -0.003, 0.0165).applyMatrix4(t.m)
      t.K.set(side * (0.0345 + 0.004 * threat), h - 0.004 + 0.005 * threat, 0.0325).lerp(t.C.set(side * 0.03, h - 0.002, 0.034), eat)
      aim(c.bones[17 + n * 3].matrix, t.H, t.K, UP)
      t.F.set(side * 0.006, 0.006 + 0.012 * threat + run * 0.006, 0.0475).lerp(t.C.set(side * 0.003, h - 0.003, 0.0305), eat)
      t.B.subVectors(t.F, t.K).normalize().multiplyScalar(0.036 * k)
      t.F.addVectors(t.K, t.B)
      const palm = c.bones[18 + n * 3].matrix
      aim(palm, t.K, t.F, UP)
      const open = 0.16 + 0.35 * threat + 0.3 * Math.max(0, Math.sin(s * 6.8 + n)) * (c.mode === 'feed' ? 1 : 0)
      c.bones[19 + n * 3].matrix.makeRotationZ(open).setPosition(0.0205 * k, 0.0035 * k, 0).premultiply(palm)
      // 眼
      t.q2.setFromAxisAngle(t.A.set(0.25, 0, -side).normalize(), 0.22 + 0.1 * Math.sin(s * 0.9 + n * 2) + 0.5 * smoothstep(0.2, 1, c.sink))
      c.bones[23 + n].matrix.makeRotationFromQuaternion(t.q2).setPosition(side * 0.0125, 0.0085, 0.0215).premultiply(t.m)
    }
  }

  return (
    <>
      <primitive object={holes} />
      {crabs.map((c) => (
        <primitive key={c.root.uuid} object={c.root} />
      ))}
    </>
  )
}
