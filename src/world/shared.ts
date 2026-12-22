import {
  CubeUVReflectionMapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshDepthMaterial,
  NoColorSpace,
  RGBADepthPacking,
  RepeatWrapping,
  Texture,
  TextureLoader,
  ClampToEdgeWrapping,
  Vector3,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { useLoader } from '@react-three/fiber'
import { useXRift } from '@xrift/world-components'

export { CubeUVReflectionMapping }

/** 空の写真の太陽の向き（scripts/assets/textures.py が出力する値） */
export const SUN = new Vector3(0.554, 0.742, 0.378).normalize()

/** タッチ端末では格子・葉・影を減らす */
export const LOW = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

const none = new Texture()

/**
 * すべてのマテリアルが同じオブジェクトを参照する uniform。
 * R3F 9.6 以降は JSX で渡した uniform をコピーするので、必ず命令的に作ったマテリアルから参照する。
 */
export const U = {
  uTime: { value: 0 },
  uSun: { value: SUN },
  uSky: { value: none },
  uWater: { value: none },
  uFoam: { value: none },
}

export function useTex(name: string, repeat = true, aniso = 8) {
  const { baseUrl } = useXRift()
  const t = useLoader(TextureLoader, `${baseUrl}${name}`)
  if (!t.userData.ready) {
    t.userData.ready = true
    t.colorSpace = NoColorSpace
    t.wrapS = RepeatWrapping
    t.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping
    t.minFilter = LinearMipmapLinearFilter
    t.magFilter = LinearFilter
    t.anisotropy = LOW ? 4 : aniso
    t.needsUpdate = true
  }
  return t
}

type Patch = (shader: WebGLProgramParametersWithUniforms) => void

/** 標準マテリアルに手を加える。key はプログラムのキャッシュを分ける名前 */
export function patch<T extends Material>(material: T, key: string, fn: Patch) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U)
    fn(shader)
  }
  material.customProgramCacheKey = () => key
  return material
}

export function depthMaterial(key: string, fn: Patch) {
  return patch(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), `depth-${key}`, fn)
}

/** 空の写真を読む。8bit に収めた輝度を HDR へ戻し、雲の層に沿って 2 位相でずらす */
export const SKY_GLSL = /* glsl */ `
uniform sampler2D uSky;
uniform vec3 uSun;
vec3 skyFetch(vec3 d, float lod) {
  vec2 uv = vec2(atan(d.z, d.x)*.15915494 + .5, asin(clamp(d.y, 0., 1.))*.63661977);
  return textureLod(uSky, vec2(uv.x, clamp(uv.y, .001, .999)), lod).rgb;
}
vec3 skyColor(vec3 dir, float lod, float time) {
  dir.y = max(dir.y, 0.);
  dir = normalize(dir);
  float keep = smoothstep(.985, .8, dot(dir, uSun));
  vec2 wind = vec2(.33, -.2)*dir.y*keep;
  float a = fract(time/210.), b = fract(time/210. + .5);
  vec3 ea = skyFetch(normalize(vec3(dir.xz + wind*(a - .5), dir.y).xzy), lod);
  vec3 eb = skyFetch(normalize(vec3(dir.xz + wind*(b - .5), dir.y).xzy), lod);
  vec3 e = pow(mix(ea, eb, abs(2.*a - 1.)), vec3(2.2));
  vec3 L = e/max(1. - e, .008);
  // 南国の澄んだ空に寄せる: 青は濃く、雲は白く
  float g = dot(L, vec3(.3, .5, .2));
  float cloud = smoothstep(.62, 1.05, L.r/max(L.b, 1e-3));
  L = mix(mix(vec3(g), L, 1.2)*vec3(.58, .86, 1.0), vec3(g)*vec3(1.03, 1.02, 1.02)*1.34, cloud);
  // 水平線の霞
  float haze = exp(-dir.y*9.);
  return mix(L*.72, vec3(.36, .52, .68), haze*.5);
}
`

export const WIND_GLSL = /* glsl */ `
uniform float uTime;
float gust(vec2 p) {
  float t = uTime;
  return .55 + .3*sin(t*.43 - p.x*.06 - p.y*.035) + .2*sin(t*.91 - p.x*.11 + p.y*.07 + 1.3) + .1*sin(t*1.73 + p.x*.2);
}
`
