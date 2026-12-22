import { CapsuleCollider, RigidBody } from '@react-three/rapier'
import { useMemo } from 'react'
import { DoubleSide, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { PALMS } from './layout'
import { buildPalm, PALM_WIND, trunkPath } from './palm'
import { depthMaterial, patch, useTex, WIND_GLSL } from './shared'

type Shader = Parameters<typeof patch>[2] extends (s: infer S) => void ? S : never

const sway = (s: Shader) => {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>\nattribute vec4 aWind;\n${WIND_GLSL}\n${PALM_WIND}`)
    .replace('#include <begin_vertex>', 'vec3 transformed = palmWind(position, aWind, modelMatrix[3].xz);')
}

/** 葉の裏から透ける日の光を足す */
export const translucent = (s: Shader, amount = 0.55) => {
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uSun;')
    .replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
{ vec3 sunV = normalize((viewMatrix*vec4(uSun, 0.)).xyz);
  float back = max(dot(-normal, sunV), 0.);
  float toward = pow(max(dot(-normalize(vViewPosition), -sunV), 0.), 3.);
  reflectedLight.directDiffuse += diffuseColor.rgb*vec3(1.5, 1.75, .55)*back*(.45 + toward)*${amount.toFixed(2)}; }`,
    )
}

export function Palms() {
  const bark = useTex('bark.jpg')
  const barkN = useTex('bark-normal.jpg')
  const mats = useMemo(() => {
    const trunk = new MeshStandardMaterial({ vertexColors: true, roughness: 0.93 })
    patch(trunk, 'trunk', (s) => {
      sway(s)
      Object.assign(s.uniforms, { tBark: { value: bark }, tBarkN: { value: barkN } })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vUvB;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvUvB = uv;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vUvB; uniform sampler2D tBark, tBarkN;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec3 bk = texture2D(tBark, vUvB*vec2(1., 1.15)).rgb;
diffuseColor.rgb *= pow(bk, vec3(2.0))*2.05;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `{ vec3 bn = texture2D(tBarkN, vUvB*vec2(1., 1.15)).xyz*2. - 1.;
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 s0 = dFdx(vUvB), s1 = dFdy(vUvB);
  vec3 T = q0*s1.y - q1*s0.y, B = q1*s0.x - q0*s1.x;
  float il = inversesqrt(max(max(dot(T,T), dot(B,B)), 1e-12));
  normal = normalize(normal + (T*bn.x + B*bn.y)*il*1.1*sign(s0.x*s1.y - s0.y*s1.x)); }`,
        )
    })
    const leaf = new MeshStandardMaterial({ vertexColors: true, roughness: 0.52, side: DoubleSide })
    patch(leaf, 'palm-leaf', (s) => {
      sway(s)
      translucent(s)
    })
    return { trunk, leaf, depth: depthMaterial('palm', sway) }
  }, [bark, barkN])

  const palms = useMemo(
    () =>
      PALMS.map((p) => {
        const path = trunkPath(p.spec, 3)
        const col = path.slice(1).map((b, i) => {
          const a = path[i]
          const d = b.clone().sub(a)
          const half = d.length() / 2
          const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())
          return { mid: a.clone().lerp(b, 0.5), half, q }
        })
        return { ...p, geo: buildPalm(p.spec), col }
      }),
    [],
  )
  return (
    <>
      {palms.map((p) => (
        <group key={p.spec.seed} position={[p.x, p.y, p.z]}>
          <mesh geometry={p.geo.trunk} material={mats.trunk} customDepthMaterial={mats.depth} castShadow receiveShadow />
          <mesh geometry={p.geo.leaf} material={mats.leaf} customDepthMaterial={mats.depth} castShadow receiveShadow />
          <RigidBody type="fixed" colliders={false}>
            {p.col.slice(0, 2).map((c, i) => (
              <CapsuleCollider key={i} args={[c.half, 0.17]} position={c.mid} quaternion={c.q} />
            ))}
          </RigidBody>
        </group>
      ))}
    </>
  )
}
