import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BackSide,
  ClampToEdgeWrapping,
  DirectionalLight,
  Mesh,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three'
import { LOW, SKY_GLSL, SUN, U, useTex } from './shared'

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix*vec4(mat3(modelViewMatrix)*position, 1.);
  gl_Position = p.xyww;
}`

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform float uTime, uEnv;
${SKY_GLSL}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyColor(d, uEnv > .5 ? 4. : 0., uTime);
  if (uEnv > .5) {
    // 環境光用: 下半分は日の当たった砂と海の照り返し
    vec3 ground = mix(vec3(.06,.16,.19), vec3(.30,.25,.18), smoothstep(-.05, -.5, d.y));
    c = min(c, vec3(2.))*vec3(.74, .70, .66);
    c = mix(c, ground, smoothstep(.0, -.04, d.y));
    gl_FragColor = vec4(c, 1.);
    return;
  }
  float s = max(dot(d, uSun), 0.);
  c += vec3(1.,.96,.88)*(smoothstep(.99994, .99998, s)*60. + pow(s, 900.)*2.2 + pow(s, 60.)*.16);
  // 階調の縞を散らす
  c *= 1. + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)))*43758.5453) - .5)*.012;
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const makeSky = (env: boolean) => {
  const m = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: BackSide, depthWrite: false })
  Object.assign(m.uniforms, U, { uEnv: { value: env ? 1 : 0 } })
  return m
}

/** 影の範囲の半径[m] */
const SHADOW = LOW ? 18 : 26
const SHADOW_MAP = LOW ? 1024 : 2048

export function Sky() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const tex = useTex(LOW || gl.capabilities.maxTextureSize < 8192 ? 'sky-4k.jpg' : 'sky-8k.jpg', false)
  const water = useTex('water.png')
  const foam = useTex('foam.jpg')
  U.uSky.value = tex
  U.uWater.value = water
  U.uFoam.value = foam
  if (tex.wrapT !== ClampToEdgeWrapping) tex.wrapT = ClampToEdgeWrapping
  tex.wrapS = RepeatWrapping

  const dome = useMemo(() => new SphereGeometry(1, 48, 32), [])
  const mat = useMemo(() => makeSky(false), [])
  const light = useRef<DirectionalLight>(null)

  useEffect(() => {
    const gen = new PMREMGenerator(gl)
    const s = new Scene()
    s.add(new Mesh(dome, makeSky(true)))
    const rt = gen.fromScene(s, 0, 0.1, 10)
    const before = scene.environment
    scene.environment = rt.texture
    gen.dispose()
    return () => {
      scene.environment = before
      rt.dispose()
    }
  }, [gl, scene, dome, tex])

  const v = useMemo(() => ({ at: new Vector3(), cam: new Vector3(), fwd: new Vector3() }), [])
  useFrame(({ camera }, dt) => {
    U.uTime.value += Math.min(dt, 0.1)
    const l = light.current
    if (!l) return
    // 影の範囲を見ている方向へ寄せ、画素の単位で動かしてちらつきを防ぐ
    camera.getWorldPosition(v.cam)
    camera.getWorldDirection(v.fwd)
    v.at.copy(v.cam).addScaledVector(v.fwd.setY(0).normalize(), SHADOW * 0.62)
    const step = ((SHADOW * 2) / SHADOW_MAP) * 16
    v.at.set(Math.round(v.at.x / step) * step, 0, Math.round(v.at.z / step) * step)
    l.target.position.copy(v.at)
    l.position.copy(v.at).addScaledVector(SUN, 60)
    l.target.updateMatrixWorld()
  })

  return (
    <>
      <mesh geometry={dome} material={mat} frustumCulled={false} renderOrder={-10} />
      <directionalLight
        ref={light}
        color="#fff0d8"
        intensity={2.95}
        castShadow
        shadow-mapSize={[SHADOW_MAP, SHADOW_MAP]}
        shadow-bias={-0.00025}
        shadow-normalBias={0.018}
        shadow-radius={1.5}
        shadow-camera-near={5}
        shadow-camera-far={110}
        shadow-camera-left={-SHADOW}
        shadow-camera-right={SHADOW}
        shadow-camera-top={SHADOW}
        shadow-camera-bottom={-SHADOW}
      />
    </>
  )
}
