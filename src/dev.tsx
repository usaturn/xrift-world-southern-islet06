/**
 * 開発環境用エントリーポイント（npm run dev だけで使う）
 *
 * ?cam=x,y,z,yaw,pitch,秒;... を付けると、固定カメラで各視点を 1 枚ずつ window.shots に撮る（y は地面からの高さ）。
 */
import { XRiftProvider } from '@xrift/world-components'
import { DevEnvironment, type CameraConfig, type PhysicsConfig } from '@xrift/world-components/dev'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Physics, useBeforePhysicsStep } from '@react-three/rapier'
import { Suspense, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { PCFShadowMap } from 'three'
import { World } from './World'
import { SPAWN } from './world/layout'
import { U } from './world/shared'
import { heightAt } from './world/shore'
import xriftConfig from '../xrift.json'

const root = document.getElementById('root')
if (!root) throw new Error('Root element not found')

const config = xriftConfig.world as { physics?: PhysicsConfig; camera?: CameraConfig; outputBufferType?: string }
const query = new URLSearchParams(location.search)
const views = query.get('cam')?.split(';').map((v) => v.split(',').map(Number))
const shots: string[] = []
Object.assign(window, { shots })

// プレビューの物理は可変の時間刻みなので、描画が詰まると薄い地面をすり抜ける。CCD で防ぐ
function PreviewCollisions() {
  useBeforePhysicsStep((world) => {
    world.forEachRigidBody((body) => {
      if (body.isDynamic() && !body.isCcdEnabled()) body.enableCcd(true)
    })
  })
  return null
}

// 視点を 1 フレームずつ切り替えて描き、撮り終えたら描画を止める
function FixedCamera({ views }: { views: number[][] }) {
  const { camera, gl, scene, setFrameloop } = useThree()
  const step = useRef(-2)
  useFrame(() => {
    if (step.current > 0) shots.push(gl.domElement.toDataURL('image/jpeg', 0.93))
    if (step.current >= views.length) {
      document.body.dataset.done = '1'
      setFrameloop('never')
      return
    }
    const v = views[Math.max(0, step.current)]
    const y = v[6] ? 0 : Math.max(heightAt(v[0], v[2]), 0)
    camera.position.set(v[0], y + v[1], v[2])
    camera.rotation.set((v[4] * Math.PI) / 180, (v[3] * Math.PI) / 180, 0, 'YXZ')
    U.uTime.value = v[5] ?? 20
    scene.updateMatrixWorld()
    step.current++
  }, -1)
  return null
}

createRoot(root).render(
  <XRiftProvider baseUrl="/">
    {views ? (
      <Canvas
        shadows={{ type: PCFShadowMap }} camera={{ fov: Number(query.get('fov') ?? 62), near: 0.05, far: 3000 }}
        gl={{ preserveDrawingBuffer: true }}
        dpr={1}
      >
        <Physics>
          <Suspense fallback={null}>
            <World />
            <FixedCamera views={views} />
          </Suspense>
        </Physics>
      </Canvas>
    ) : (
      <DevEnvironment
        moveSpeed={3.2}
        spawnPosition={[SPAWN.x, heightAt(SPAWN.x, SPAWN.z) + 0.9, SPAWN.z]}
        physicsConfig={config.physics}
        camera={{ ...config.camera, fov: 62 }}
        outputBufferType={config.outputBufferType}
      >
        <PreviewCollisions />
        <World />
      </DevEnvironment>
    )}
  </XRiftProvider>,
)
