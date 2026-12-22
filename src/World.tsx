import { SpawnPoint } from '@xrift/world-components'
import { Birds } from './world/Birds'
import { Bottles } from './world/Bottles'
import { Crabs } from './world/Crabs'
import { Plants } from './world/Plants'
import { Sound } from './world/Sound'
import { Strand } from './world/Strand'
import { Palms } from './world/Palms'
import { heightAt } from './world/shore'
import { Shore } from './world/Shore'
import { Sky } from './world/Sky'
import { SPAWN } from './world/layout'

export interface WorldProps {
  position?: [number, number, number]
  scale?: number
}

export const World: React.FC<WorldProps> = ({ position = [0, 0, 0], scale = 1 }) => (
  <group position={position} scale={scale}>
    <Sky />
    <Shore />
    <Palms />
    <Plants />
    <Strand />
    <Bottles />
    <Crabs />
    <Birds />
    <Sound />
    <group visible={false}>
      <SpawnPoint position={[SPAWN.x, heightAt(SPAWN.x, SPAWN.z) + 0.1, SPAWN.z]} yaw={SPAWN.yaw} />
    </group>
  </group>
)
