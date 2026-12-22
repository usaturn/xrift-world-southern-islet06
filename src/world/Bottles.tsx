import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import {
  BackSide,
  Color,
  CustomBlending,
  DoubleSide,
  FrontSide,
  Group,
  LatheGeometry,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  type Side,
} from 'three'
import { Builder, mix, rgb, v3 } from './builder'
import { BEACH, on } from './layout'
import { noise2, pointAt, seaLevel, shoreAt, swashFront } from './shore'
import { SKY_GLSL, U } from './shared'

/**
 * 薄いガラス。縁ほど厚く見えて色が濃くなり、空を映す。
 * 裏面を先に、表面を後に重ねるので、画面全体の追加描画（transmission）は要らない。
 */
const glass = (tint: [number, number, number], side: Side) => {
  const m = new ShaderMaterial({
    vertexShader: /* glsl */ `
varying vec3 vN, vW; varying vec3 vL;
void main() { vN = normalize(mat3(modelMatrix)*normal); vL = position; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec3 vN, vW, vL;
uniform float uTime; uniform vec3 uTint; uniform float uBack; uniform sampler2D uFoam;
${SKY_GLSL}
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = normalize(vN); if (dot(N, V) < 0.) N = -N;
  // 手吹きのガラスのわずかな歪み
  vec2 w = texture2D(uFoam, vec2(atan(vL.z, vL.x)*.3, vL.y*2.2)).bg - .5;
  N = normalize(N + vec3(w.x, w.y*.3, -w.x)*.09);
  float nv = max(dot(N, V), 0.);
  float F = .04 + .96*pow(1. - nv, 5.);
  vec3 R = reflect(-V, N);
  vec3 env = R.y > 0. ? skyColor(R, 2., uTime) : vec3(.40,.33,.24)*(.7 + .3*R.y);
  env = mix(vec3(.36,.36,.33), env, smoothstep(-.12, .12, R.y));
  float thick = 1./max(nv, .16);
  vec3 T = pow(uTint, vec3(thick*.42));
  // 擦れて曇った表面と、付いた砂粒
  float haze = smoothstep(.45, .8, texture2D(uFoam, vec2(vL.y*3., atan(vL.z, vL.x)*.5)).b)*.16;
  float a = 1. - dot(T, vec3(.3,.5,.2));
  vec3 inner = uTint*vec3(.62,.60,.52)*a;
  vec3 H = normalize(V + uSun);
  float spec = pow(max(dot(N, H), 0.), 700.)*14. + pow(max(dot(N, H), 0.), 60.)*.12;
  vec3 c = inner*(1. - F) + env*F*(uBack > .5 ? .5 : 1.) + vec3(1.,.96,.88)*spec*(uBack > .5 ? .4 : 1.) + vec3(.5,.47,.4)*haze;
  float A = 1. - (1. - a)*(1. - F)*(1. - haze);
  gl_FragColor = vec4(c/max(A, .05), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb*A, A);
}`,
    side,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  })
  Object.assign(m.uniforms, U, { uTint: { value: new Color(...tint) }, uBack: { value: side === BackSide ? 1 : 0 } })
  return m
}

/** 瓶の断面（半径, 高さ）。滑らかにつなぐ */
const profile = (pts: [number, number][]) => {
  const out: Vector2[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    for (let k = 0; k < 6; k++) {
      const t = k / 6
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
      out.push(new Vector2(Math.max(0, f(p0[0], p1[0], p2[0], p3[0])), f(p0[1], p1[1], p2[1], p3[1])))
    }
  }
  out.push(new Vector2(...pts[pts.length - 1]))
  return out
}
const WINE = profile([[0, 0.022], [0.018, 0.014], [0.033, 0.002], [0.0365, 0.012], [0.0368, 0.09], [0.0365, 0.17], [0.03, 0.2], [0.0165, 0.228], [0.014, 0.25], [0.0138, 0.284], [0.0158, 0.287], [0.0158, 0.297], [0.0135, 0.3]])
const RUM = profile([[0, 0.014], [0.03, 0.004], [0.045, 0.006], [0.048, 0.02], [0.048, 0.1], [0.045, 0.125], [0.028, 0.148], [0.0165, 0.165], [0.0155, 0.195], [0.019, 0.198], [0.019, 0.212], [0.015, 0.215]])
const SMALL = profile([[0, 0.008], [0.022, 0.002], [0.027, 0.008], [0.027, 0.075], [0.024, 0.09], [0.011, 0.104], [0.0105, 0.122], [0.0145, 0.124], [0.0145, 0.131], [0.011, 0.133]])

/** 巻いた手紙。紙の渦を断面に持つ */
function scroll() {
  const b = new Builder()
  b.surface(
    64, 10,
    (u, v, o) => {
      const a = u * Math.PI * 5
      const r = 0.006 + 0.0075 * u + 0.0008 * Math.sin(v * 9 + a)
      o.set(Math.cos(a) * r, (v - 0.5) * 0.115 + 0.003 * Math.sin(a * 0.7), Math.sin(a) * r)
    },
    (u, v) => mix(rgb(0.72, 0.6, 0.41), rgb(0.55, 0.41, 0.24), Math.max(Math.abs(v - 0.5) * 2, 0) ** 4 + 0.35 * noise2(u * 30, v * 12)),
  )
  // 結んだ麻ひも
  for (const y of [-0.004, 0, 0.004])
    b.tube(
      Array.from({ length: 19 }, (_, i) => {
        const a = (i / 18) * Math.PI * 2
        return v3(Math.cos(a) * 0.0145, y, Math.sin(a) * 0.0145)
      }),
      () => 0.0012, 5, () => rgb(0.45, 0.33, 0.18),
    )
  return b.build()
}

/** 瓶に入り込んだ砂 */
function sandFill(R: number, h: number) {
  const b = new Builder()
  b.surface(24, 8, (u, v, o) => {
    const a = u * Math.PI * 2
    o.set(Math.cos(a) * R * v, h + R * v * Math.cos(a) * 0.55 + 0.002 * noise2(u * 20, v * 9), Math.sin(a) * R * v)
  }, () => rgb(0.5, 0.41, 0.29), undefined, true)
  b.surface(24, 4, (u, v, o) => {
    const a = u * Math.PI * 2
    o.set(Math.cos(a) * R, 0.012 + (h + R * Math.cos(a) * 0.55 - 0.012) * v, Math.sin(a) * R)
  }, () => rgb(0.46, 0.37, 0.26))
  return b.build()
}

function corkGeo(r: number, y: number) {
  const b = new Builder()
  b.surface(20, 6, (u, v, o) => {
    const a = u * Math.PI * 2
    const k = v < 0.15 ? v / 0.15 : 1
    o.set(Math.cos(a) * r * k, y + 0.022 * (1 - Math.max(0, (v - 0.15) / 0.85)), Math.sin(a) * r * k)
  }, (u, v) => mix(rgb(0.55, 0.38, 0.22), rgb(0.32, 0.2, 0.11), noise2(u * 40, v * 24)), undefined, true)
  return b.build()
}

const SEGMENTS = 40

export function Bottles() {
  const a = useMemo(() => {
    const solid = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide })
    const pair = (t: [number, number, number]) => [glass(t, BackSide), glass(t, FrontSide)] as const
    return {
      wine: new LatheGeometry(WINE, SEGMENTS),
      rum: new LatheGeometry(RUM, SEGMENTS),
      small: new LatheGeometry(SMALL, SEGMENTS),
      green: pair([0.16, 0.42, 0.13]),
      aqua: pair([0.6, 0.86, 0.78]),
      brown: pair([0.55, 0.24, 0.06]),
      blue: pair([0.2, 0.45, 0.78]),
      solid,
      scroll: scroll(),
      cork: corkGeo(0.0145, 0.203),
      corkS: corkGeo(0.0105, 0.122),
      fill: sandFill(0.0345, 0.05),
      fillS: sandFill(0.0255, 0.03),
    }
  }, [])

  const floater = useRef<Group>(null)
  const th = BEACH + 0.02
  useFrame(() => {
    const g = floater.current
    if (!g) return
    // 波に合わせて上下し、寄せと引きで前後に流される瓶
    const t = U.uTime.value
    const base = 2.6
    const pull = (0.6 - swashFront(t - 0.6, th)) * 0.24
    const d = base - pull
    const [x, z] = pointAt(th, d)
    const s = shoreAt(x, z)
    const y = seaLevel(d, th, t)
    const y2 = seaLevel(d + 0.35, th, t)
    g.position.set(x + 0.25 * Math.sin(t * 0.21), y - 0.012, z)
    const slope = Math.atan2(y2 - y, 0.35)
    g.rotation.set(slope * s.nz * 0.8 + 0.1 * Math.sin(t * 1.9), 0.6 * Math.sin(t * 0.17) + 0.5, 1.32 - slope * s.nx * 0.8 + 0.09 * Math.sin(t * 2.3 + 1), 'YXZ')
  })

  const glassPair = (geo: LatheGeometry, m: readonly [ShaderMaterial, ShaderMaterial]) => (
    <>
      <mesh geometry={geo} material={m[0]} renderOrder={2} />
      <mesh geometry={geo} material={m[1]} renderOrder={4} />
    </>
  )
  const at = (dth: number, d: number, up: number): [number, number, number] => {
    const p = on(BEACH + dth, d)
    return [p.x, p.y + up, p.z]
  }
  return (
    <>
      {/* 手紙の入った瓶。浜に斜めに刺さる */}
      <group position={at(0.115, -7.3, -0.028)} rotation={[0.5, 0.5, -0.72]} scale={1.25}>
        {glassPair(a.rum, a.aqua)}
        <mesh geometry={a.scroll} material={a.solid} position={[0.004, 0.078, 0]} rotation={[0.08, 0, 0.14]} renderOrder={3} castShadow />
        <mesh geometry={a.cork} material={a.solid} castShadow />
      </group>
      {/* 砂に半ば埋もれた緑の瓶 */}
      <group position={at(-0.06, -6.3, 0.026)} rotation={[1.32, 0.9, 0.12, 'YXZ']} scale={1.1}>
        {glassPair(a.wine, a.green)}
        <mesh geometry={a.fill} material={a.solid} renderOrder={3} />
      </group>
      <group position={at(0.27, -6.0, 0.004)} rotation={[1.25, 2.6, 0.1, 'YXZ']}>
        {glassPair(a.small, a.brown)}
        <mesh geometry={a.fillS} material={a.solid} renderOrder={3} />
      </group>
      <group position={at(-0.25, -6.6, 0.006)} rotation={[1.45, 4.2, -0.05, 'YXZ']}>
        {glassPair(a.small, a.blue)}
        <mesh geometry={a.corkS} material={a.solid} />
      </group>
      {/* 波に漂う瓶 */}
      <group ref={floater} scale={1.15}>
        {glassPair(a.rum, a.aqua)}
        <mesh geometry={a.cork} material={a.solid} castShadow />
      </group>
    </>
  )
}
