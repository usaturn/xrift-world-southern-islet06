import { RigidBody, TrimeshCollider } from '@react-three/rapier'
import { useMemo } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector3,
} from 'three'
import { heightAt, phaseOffset, pointAt, shoreAt, shoreRadius, SHORE_GLSL } from './shore'
import { LOW, patch, SKY_GLSL, U, useTex } from './shared'

const TAU = Math.PI * 2

/** 汀線からの距離の並び。寄せ波が動く範囲を細かくする */
function rings(from: number, to: number, fine: number) {
  const out: number[] = []
  let d = from
  while (d < to) {
    out.push(d)
    const inland = Math.max(0, -d - 7)
    const sea = Math.max(0, d - 14)
    d += fine * (1 + inland * 0.3 + sea * 0.13 + sea * sea * 0.0012)
  }
  out.push(to)
  return out
}

function gridIndex(segs: number, rows: number) {
  const idx = new Uint32Array(segs * (rows - 1) * 6)
  let k = 0
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i
      const b = a + segs + 1
      idx.set([a, a + 1, b, a + 1, b + 1, b], k)
      k += 6
    }
  return idx
}

/** 汀線に沿った格子。aShore = (d, θ, 位相のずれ, 地面の高さ)、aDir = 沖の向き */
function shoreGrid(segs: number, ds: number[], sand: boolean) {
  const rows = ds.length
  const n = (segs + 1) * rows
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  const sh = new Float32Array(n * 4)
  const dir = new Float32Array(n * 2)
  let v = 0
  for (const d0 of ds)
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * TAU
      let x: number
      let z: number
      if (sand && d0 < 0) {
        // 内陸は中心へ縮めて、格子が中心を越えないようにする
        const r = shoreRadius(th) * Math.max(0, 1 + d0 / -ds[0])
        x = Math.cos(th) * r
        z = Math.sin(th) * r
      } else [x, z] = pointAt(th, d0)
      const p = shoreAt(x, z)
      const y = heightAt(x, z, p.d)
      pos.set([x, sand ? y : 0, z], v * 3)
      sh.set([p.d, th, phaseOffset(th), y], v * 4)
      dir.set([p.nx, p.nz], v * 2)
      nor[v * 3 + 1] = 1
      v++
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('normal', new BufferAttribute(nor, 3))
  g.setAttribute('aShore', new BufferAttribute(sh, 4))
  g.setAttribute('aDir', new BufferAttribute(dir, 2))
  g.setIndex(new BufferAttribute(gridIndex(segs, rows), 1))
  if (sand) {
    g.computeVertexNormals()
    // θ = 0 と 2π の頂点は別々なので、法線をそろえて継ぎ目を消す
    const a = g.getAttribute('normal')
    const m = new Vector3()
    const w = new Vector3()
    for (let j = 0; j < rows; j++) {
      const p = j * (segs + 1)
      m.fromBufferAttribute(a, p).add(w.fromBufferAttribute(a, p + segs)).normalize()
      a.setXYZ(p, m.x, m.y, m.z)
      a.setXYZ(p + segs, m.x, m.y, m.z)
    }
  }
  return g
}

function useSand() {
  const detail = useTex('sand-detail.jpg')
  const normal = useTex('sand-normal.jpg')
  const ripple = useTex('ripple-normal.jpg')
  const grit = useTex('shellgrit.jpg')
  const gritN = useTex('shellgrit-normal.jpg')
  return useMemo(() => {
    const m = new MeshStandardMaterial({ roughness: 1, metalness: 0 })
    return patch(m, 'sand', (s) => {
      Object.assign(s.uniforms, {
        tDetail: { value: detail },
        tNormal: { value: normal },
        tRipple: { value: ripple },
        tGrit: { value: grit },
        tGritN: { value: gritN },
      })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec4 aShore; attribute vec2 aDir;
varying vec4 vShore; varying vec2 vDir; varying vec3 vW; varying vec3 vNw;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vShore = aShore; vDir = aDir; vNw = normal; vW = (modelMatrix*vec4(position,1.)).xyz;`)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec4 vShore; varying vec2 vDir; varying vec3 vW; varying vec3 vNw;
uniform sampler2D tDetail, tNormal, tRipple, tGrit, tGritN, uWater, uFoam;
${SHORE_GLSL}
${SKY_GLSL}
float gWet, gFilm, gRes, gTau, gLand; vec3 gN; float gCaustic;`)
        .replace('#include <map_fragment>', `
{
  vec2 p = vW.xz; float d = vShore.x; gLand = -d;
  float excur;
  float ds = d + shoreWob(p);
  swash(ds, vShore.y, vShore.z, p, gFilm, gWet, gRes, excur, gTau);
  float mac = texture2D(uFoam, p*.021).b, mac2 = texture2D(uFoam, p*.083 + .37).b;
  float dist = length(cameraPosition - vW);
  mat2 rot = mat2(.80,.60,-.60,.80);
  vec3 d1 = texture2D(tDetail, p*.62).rgb*2., d2 = texture2D(tDetail, rot*p*.171).rgb*2.;
  vec3 det = mix(d1*d1, vec3(1.), .25)*mix(vec3(1.), d2*d2, .35);
  // 乾いた砂: 細かい珊瑚砂。陸側ほど乾いて白い
  vec3 dry = mix(vec3(.44,.34,.225), vec3(.54,.45,.325), smoothstep(3., 9., gLand + (mac-.5)*5.));
  dry *= det*(.86 + .28*mac2);
  // 近くでは砂粒が見える
  float close = 1. - smoothstep(1.2, 7., dist);
  if (close > 0.) {
    float g1 = texture2D(tDetail, rot*p*2.9).g, g2 = texture2D(tDetail, p*7.3 + .3).r;
    dry *= mix(1., .38 + 1.15*pow(g1*1.42, 2.2)*mix(1., pow(g2*1.42, 2.4), .6), close*.62);
  }
  // 打ち上げられた貝殻の帯
  float band = exp(-pow((gLand - 6.1 - (mac-.5)*3.2)/.75, 2.))*.95 + exp(-pow((gLand - 9.4 - (mac2-.5)*2.6)/.5, 2.))*.55;
  band = clamp(band*smoothstep(.36, .62, mac2 + .12), 0., 1.);
  vec3 gt = texture2D(tGrit, rot*p*.72).rgb; gt = pow(gt, vec3(2.2))*2.5;
  dry = mix(dry, dry*.35 + gt*vec3(.62,.5,.38), band);
  // 草地の下は落ち葉と腐植が混じる
  float soil = smoothstep(12.5, 20., gLand + (mac2-.5)*9.);
  dry = mix(dry, dry*vec3(.52,.47,.37), soil*.75);
  float capil = smoothstep(-6.2, -2.6, d + (mac-.5)*1.4)*.42;
  gWet = max(gWet, capil);
  if (ds > SB) gWet = 1.;
  // 濡れた砂は暗く、色が濃くなる
  vec3 wetCol = pow(dry, vec3(1.2))*vec3(.076,.069,.065);
  vec3 col = mix(dry, wetCol, smoothstep(.04, .62, gWet));
  col = mix(col, vec3(.75), gRes*.45*smoothstep(.35,.7, texture2D(uFoam, p*.55).g));
  // 水中: 海底の模様、コースティクス、光の吸収
  float dep = max(-vShore.w, 0.);
  if (d > 0.) {
    float weed = smoothstep(.56, .7, texture2D(uFoam, p*.0137 + .2).b)*smoothstep(11., 20., d);
    vec3 under = mix(dry*vec3(.80,.80,.76), vec3(.055,.075,.04)*(.6 + mac2), weed*.8);
    col = mix(col, under, smoothstep(.5, 4., d));
    vec2 cu = p*.19;
    vec2 wob = (texture2D(uWater, p*.05 + uTime*.01).rg - .5)*.22;
    float c1 = texture2D(uWater, cu + wob + vec2(uTime*.021, uTime*.013)).b;
    float c2 = texture2D(uWater, rot*cu*1.23 - wob + vec2(-uTime*.017, uTime*.019)).b;
    gCaustic = min(c1*c1, c2*c2)*5.5;
    col *= mix(1., .62 + gCaustic*1.5, smoothstep(.05, .45, dep)*exp(-dep*.18));
    col *= exp(-vec3(.55,.085,.055)*dep*1.9);
  }
  diffuseColor.rgb = col;
  // 法線
  float nearF = 1. - smoothstep(18., 60., dist);
  vec2 n1 = texture2D(tNormal, p*.62).rg*2. - 1.;
  vec2 n2 = texture2D(tNormal, rot*p*.23).rg*2. - 1.;
  vec2 n3 = texture2D(tRipple, mat2(.94,.34,-.34,.94)*p*.33).rg*2. - 1.;
  vec2 ng = texture2D(tGritN, rot*p*.72).rg*2. - 1.;
  float rough = 1. - gWet*.88;
  float rip = smoothstep(6.5, 10., gLand)*(1.-soil)*smoothstep(.35,.6,mac2) + smoothstep(1.5, 5., d)*.9;
  n1 += (texture2D(tNormal, rot*p*3.1).rg*2. - 1.)*(1. - smoothstep(1., 6., dist))*.9;
  vec2 nn = (n1*.75 + n2*1.15)*rough*(.35 + .65*nearF) + n3*rip*.9 + ng*band*.9*(1.-gWet*.5);
  gN = normalize(vNw + vec3(nn.x, 0., nn.y));
}`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(.96, .42, smoothstep(.3, 1., gWet));`)
        .replace('#include <normal_fragment_maps>', `normal = normalize((viewMatrix*vec4(gN, 0.)).xyz);`)
        .replace('#include <opaque_fragment>', `
{ // 水を含んだばかりの砂は空を映す
  float dd = vShore.x;
  if (dd < 1.5 && gWet > .4) {
    vec3 V = normalize(cameraPosition - vW);
    vec3 N = normalize(vec3(0.,1.,0.) + (gN - vec3(0.,1.,0.))*.28);
    float nv = max(dot(N, V), 0.);
    float shine = smoothstep(.72, 1., gWet);
    float F = (.02 + .98*pow(1. - nv, 5.))*shine;
    outgoingLight += skyColor(reflect(-V, N), 3.5, uTime)*F*.85;
    vec3 Hh = normalize(V + uSun);
    outgoingLight += vec3(1.,.93,.8)*pow(max(dot(N, Hh), 0.), 260.)*shine*2.5;
  }
}
#include <opaque_fragment>`)
    })
  }, [detail, normal, ripple, grit, gritN])
}

const OCEAN_VERT = /* glsl */ `
attribute vec4 aShore; attribute vec2 aDir;
varying vec4 vShore; varying vec2 vDir; varying vec3 vW; varying float vSwell;
${SHORE_GLSL}
void main() {
  vShore = aShore; vDir = aDir;
  vec3 p = position;
  float d = aShore.x, crest, brk, len;
  float y = seaWave(d, aShore.z, aShore.y, crest, brk, len);
  // 砕ける前の波頂を岸側へ傾ける
  float lean = max(y, 0.)*smoothstep(3.2, 0., abs(crest))*smoothstep(26., 9., d);
  p.xz -= aDir*lean*.75;
  // 沖のうねり
  float far = smoothstep(9., 55., d)*(1. - smoothstep(260., 800., d));
  float t = uTime; vec2 w = position.xz;
  vSwell = .20*sin(dot(w, vec2(.115,.05)) + t*1.02) + .13*sin(dot(w, vec2(-.07,.19)) + t*1.36 + 1.)
         + .08*sin(dot(w, vec2(.31,.17)) + t*1.85 + 2.) + .05*sin(dot(w, vec2(-.4,.33)) + t*2.25);
  y += vSwell*far;
  // 遡上した薄い水の膜
  float film, wet, res, ex, tau;
  float ds = d + shoreWob(position.xz);
  swash(ds, aShore.y, aShore.z, position.xz, film, wet, res, ex, tau);
  if (d < 1.6) {
    float lens = .012 + .105*(1. - exp(-max(film, 0.)/1.4))*(tau < .34 ? 1. : mix(1., .35, (tau-.34)/.66));
    float yf = film > -.35 ? aShore.w + mix(-.03, lens, smoothstep(-.35, .1, film)) : aShore.w - .06;
    y = mix(max(y, yf), y, smoothstep(.9, 1.6, d));
    if (ds < SB) y = yf + max(y - max(yf, y), 0.);
  }
  p.y = y;
  vec4 mw = modelMatrix*vec4(p, 1.);
  vW = mw.xyz;
  gl_Position = projectionMatrix*viewMatrix*mw;
}`

const OCEAN_FRAG = /* glsl */ `
precision highp float;
varying vec4 vShore; varying vec2 vDir; varying vec3 vW; varying float vSwell;
uniform sampler2D uWater, uFoam;
${SHORE_GLSL}
${SKY_GLSL}
vec2 rip(vec2 uv) { return texture2D(uWater, uv).rg*2. - 1.; }
void main() {
  float d = vShore.x, th = vShore.y, q = vShore.z;
  vec2 p = vW.xz, dir = normalize(vDir);
  float film, wet, res, ex, tau;
  float ds = d + shoreWob(p);
  swash(ds, th, q, p, film, wet, res, ex, tau);
  if (ds < SB && film < 0.) discard;
  float crest, brk, len, c2, b2, l2;
  float h = seaWave(d, q, th, crest, brk, len);
  float hd = seaWave(d + .12, q, th, c2, b2, l2);
  float slope = (hd - h)/.12*smoothstep(-.2, 1.5, d);
  float dist = length(cameraPosition - vW);
  vec3 V = (cameraPosition - vW)/dist;
  float t = uTime;
  // 細かな波。寄せ波の上では流れに乗せ、遠くは均す
  vec2 flow = dir*ex*.7*(1. - smoothstep(0., 4., d));
  vec2 r = rip(p*.41 + flow*.41 + vec2(t*.05, t*.032))*.5
         + rip(vec2(p.y, -p.x)*.17 + vec2(-t*.022, t*.027))*.8;
  float mid = 1. - smoothstep(25., 140., dist);
  r = r*mix(.28, 1., mid) + rip(p*.031 + vec2(t*.011, -t*.007))*.9*smoothstep(8., 40., d);
  float amp = mix(.08, .23, smoothstep(0., 7., d));
  float swf = smoothstep(9., 55., d)*(1. - smoothstep(160., 500., dist));
  vec2 sg = vec2(.023,.010)*cos(dot(p, vec2(.115,.05)) + t*1.02) + vec2(-.009,.025)*cos(dot(p, vec2(-.07,.19)) + t*1.36 + 1.)
          + vec2(.025,.014)*cos(dot(p, vec2(.31,.17)) + t*1.85 + 2.) + vec2(-.02,.017)*cos(dot(p, vec2(-.4,.33)) + t*2.25);
  vec2 g = dir*clamp(slope, -1.3, 1.3)*.8 + sg*1.3*swf - r*amp;
  g *= mix(1., .45, smoothstep(60., 500., dist));
  vec3 N = normalize(vec3(-g.x, 1., -g.y));
  float nv = max(dot(N, V), .02);
  float F = .02 + .98*pow(1. - nv, 5.);
  F = mix(F, min(F, .62), smoothstep(30., 300., dist)); // 遠い海は波の傾きで反射が弱まる
  vec3 R = reflect(-V, N); R.y = abs(R.y) + .015*smoothstep(20., 200., dist);
  vec3 refl = skyColor(R, mix(1.5, 5.5, smoothstep(6., 120., dist)), t);

  float dep = max(vW.y - vShore.w, 0.);
  float path = dep*(1. + .35/max(nv, .3));
  vec3 shallow = vec3(.035,.40,.40), blue = vec3(.004,.085,.185);
  vec3 body = mix(shallow, blue, 1. - exp(-dep*.21));
  body *= .85 + .35*texture2D(uFoam, p*.006 + t*.0006).b;
  // 立ち上がった波は光を透かして明るい青緑になる
  float thin = smoothstep(.12, .6, h)*smoothstep(1.8, -.6, crest)*smoothstep(-2., -.2, crest)*smoothstep(24., 8., d);
  body += vec3(.03,.30,.27)*thin*(.6 + .9*pow(max(dot(-V.xz, normalize(uSun.xz)), 0.), 2.));
  float a = max(1. - exp(-path*.52), thin*.65);

  // 泡
  vec2 fp = p + flow;
  vec3 f1 = texture2D(uFoam, fp*.21).rgb;
  float lace = f1.r*.75 + texture2D(uFoam, vec2(fp.y, -fp.x)*.53).r*.45;
  float bub = texture2D(uFoam, fp*1.35).g;
  float x = crest;
  float wob = (f1.b - .5)*1.3;
  // 砕けた波: 前縁は不規則に張り出し、泡の塊に明暗と隙間がある
  float lump = texture2D(uFoam, vec2(p.x*.31 + t*.05, p.y*.31)).b*.6 + texture2D(uFoam, p*.93 - dir*t*.12).b*.4;
  float fine2 = texture2D(uFoam, p*.8 + dir*t*.25).r;
  float tongue = (lump - .5)*2.6 + (fine2 - .4)*.35;
  float solid = brk*smoothstep(-1.25, -.55, x + tongue*.55)*smoothstep(2.5, .2, x + wob);
  solid *= mix(1., smoothstep(.16, .5, lump*.75 + fine2*.45), smoothstep(-.4, 1.1, x)*.85);
  float behind = x > 0. ? x : x + len;
  float trail = brk*smoothstep(0., .4, behind)*exp(-behind/(len*.34));
  // 沖で波頂が崩れ始める所
  float spill = smoothstep(.62, .78, f1.b + .16*h)*smoothstep(1., .0, abs(x))*smoothstep(26., 12., d)*(1.-brk);
  // 寄せ波の先端と、引き波に残る網目
  float zone = 1. - smoothstep(.4, 3.4, d);
  float up = 1. - smoothstep(.3, .75, tau);
  float edge = exp(-pow(max(film, 0.)/mix(.1, .3, up), 1.4))*mix(.35, 1., up);
  float web = exp(-max(film, 0.)/mix(1.2, 2.9, up))*mix(.62, 1., up) + .30*(1.-smoothstep(.6, 1., tau));
  web *= zone;
  float amt = clamp(max(trail*.98, web), 0., 1.);
  float lacy = smoothstep(1.02 - amt*.92, 1.32 - amt*.86, lace);
  float foam = max(max(solid*(.55 + .5*bub), spill*.8*bub*1.3), max(lacy*(.55 + .45*bub), edge*zone*(.45 + .6*bub)*step(d, 3.)));
  foam += .09*amt;
  foam = clamp(foam, 0., 1.)*(1. - smoothstep(60., 160., d));
  // 沖の白波
  float cap = smoothstep(.735, .80, texture2D(uFoam, p*.011 + vec2(t*.004, t*.002)).b)*texture2D(uFoam, p*.09).r;
  foam = max(foam, cap*smoothstep(35., 70., d)*smoothstep(900., 300., d)*.55);

  // 太陽のきらめき
  vec3 Hh = normalize(V + uSun);
  float nh = max(dot(N, Hh), 0.);
  float sh = mix(900., 180., smoothstep(5., 160., dist));
  float glint = pow(nh, sh)*mix(6., 2.6, smoothstep(5., 160., dist));

  float light = .50;
  vec3 col = body*light*a*(1. - F) + refl*F + vec3(1.,.95,.85)*glint*(1. - foam);
  float A = 1. - (1. - a)*(1. - F);
  float shade = .76 + .30*clamp(dot(normalize(vec3(-g.x*1.6, 1., -g.y*1.6)), uSun), 0., 1.) - .12*(1.-bub);
  float fa = foam*.95;
  float clump = mix(1., .60 + .52*smoothstep(.28, .66, lump*.7 + bub*.42) + .22*smoothstep(-.6, .3, x), solid);
  col = mix(col, vec3(1.0,1.02,1.03)*shade*clump*.84, fa);
  A = 1. - (1. - A)*(1. - fa);
  // 水平線の霞
  float hz = 1. - exp(-dist*.00075);
  col = mix(col, skyColor(vec3(-V.x, .02, -V.z), 5., t)*.96, hz*.75*A);
  float edgeA = ds < SB ? smoothstep(0., .16, film) : 1.;
  gl_FragColor = vec4(col/max(A, .02), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb*A*edgeA, A*edgeA);
}`

function useOcean() {
  return useMemo(() => {
    const m = new ShaderMaterial({
      vertexShader: OCEAN_VERT,
      fragmentShader: OCEAN_FRAG,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    })
    Object.assign(m.uniforms, U)
    return m
  }, [])
}

export function Shore() {
  const sand = useSand()
  const ocean = useOcean()
  const { land, sea, floor, wall } = useMemo(() => {
    const segs = LOW ? 384 : 640
    const fine = LOW ? 0.3 : 0.2
    const land = shoreGrid(segs, rings(-31, 120, fine), true)
    const sea = shoreGrid(segs, rings(-8, 2600, fine), false)
    // 歩ける面。見た目の格子を粗くしたもの
    const f = shoreGrid(224, rings(-31, 16, 0.42), true)
    const floor = {
      v: f.getAttribute('position').array as Float32Array,
      i: f.getIndex()!.array as Uint32Array,
    }
    // 腰の深さで止める見えない壁
    const n = 96
    const v = new Float32Array((n + 1) * 6)
    for (let i = 0; i <= n; i++) {
      const [x, z] = pointAt((i / n) * TAU, 8.5)
      v.set([x, -4, z, x, 60, z], i * 6)
    }
    const idx = new Uint32Array(n * 6)
    for (let i = 0; i < n; i++) idx.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6)
    return { land, sea, floor, wall: { v, i: idx } }
  }, [])
  return (
    <>
      <RigidBody type="fixed" colliders={false} friction={0} restitution={0}>
        <TrimeshCollider args={[floor.v, floor.i]} />
        <TrimeshCollider args={[wall.v, wall.i]} />
      </RigidBody>
      <mesh geometry={land} material={sand} receiveShadow />
      <mesh geometry={sea} material={ocean} frustumCulled={false} renderOrder={1} />
    </>
  )
}
