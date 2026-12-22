import { useFrame } from '@react-three/fiber'
import { useWorldAudio } from '@xrift/world-components'
import { useEffect, useRef } from 'react'
import { Vector3 } from 'three'
import { vegetation } from './layout'
import { rng, shoreAt, smoothstep, swashShape, waveAmp, WAVE_PERIOD } from './shore'
import { U } from './shared'

interface Graph {
  ctx: AudioContext
  roar: GainNode
  crash: GainNode
  hiss: GainNode
  fizz: GainNode
  leaves: GainNode
  pan: StereoPannerNode
  crashF: BiquadFilterNode
}

/** 波の時計に合わせて合成する波音と、風に鳴る葉の音 */
export function Sound() {
  const { getContext, getDestination } = useWorldAudio()
  const graph = useRef<Graph | null>(null)
  const tick = useRef(0)
  const v = useRef({ p: new Vector3(), f: new Vector3() })

  useEffect(() => {
    const ctx = getContext()
    const sec = 9
    const buf = ctx.createBuffer(2, ctx.sampleRate * sec, ctx.sampleRate)
    const r = rng(3)
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c)
      let b0 = 0
      let b1 = 0
      let b2 = 0
      for (let i = 0; i < d.length; i++) {
        const w = r() * 2 - 1
        b0 = 0.99765 * b0 + w * 0.099046
        b1 = 0.963 * b1 + w * 0.2965164
        b2 = 0.57 * b2 + w * 1.0526913
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16
      }
    }
    const pan = ctx.createStereoPanner()
    const master = ctx.createGain()
    master.gain.value = 0.75
    pan.connect(master)
    master.connect(getDestination())
    const nodes: AudioNode[] = [pan, master]
    const srcs: AudioBufferSourceNode[] = []
    const layer = (type: BiquadFilterType, freq: number, q: number, rate: number, out: AudioNode) => {
      const s = ctx.createBufferSource()
      s.buffer = buf
      s.loop = true
      s.playbackRate.value = rate
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      const g = ctx.createGain()
      g.gain.value = 0
      s.connect(f).connect(g).connect(out)
      s.start(0, r() * sec)
      srcs.push(s)
      nodes.push(f, g)
      return { f, g }
    }
    const roar = layer('lowpass', 260, 0.4, 0.8, master)
    const crash = layer('lowpass', 900, 0.5, 1, pan)
    const hiss = layer('bandpass', 2600, 0.5, 1.1, pan)
    const fizz = layer('highpass', 5200, 0.4, 1.25, pan)
    const leaves = layer('bandpass', 3800, 0.7, 0.93, master)
    graph.current = { ctx, pan, roar: roar.g, crash: crash.g, crashF: crash.f, hiss: hiss.g, fizz: fizz.g, leaves: leaves.g }
    // 自動再生の制限で止まっているときは、最初の操作で動かす
    const wake = () => {
      if (ctx.state === 'suspended') void ctx.resume()
    }
    const events = ['pointerdown', 'touchend', 'keydown'] as const
    events.forEach((e) => window.addEventListener(e, wake))
    return () => {
      events.forEach((e) => window.removeEventListener(e, wake))
      srcs.forEach((s) => {
        s.stop()
        s.disconnect()
      })
      nodes.forEach((n) => n.disconnect())
      graph.current = null
    }
  }, [getContext, getDestination])

  useFrame(({ camera }, dt) => {
    const g = graph.current
    tick.current += dt
    if (!g || tick.current < 0.06) return
    tick.current = 0
    const { p, f } = v.current
    camera.getWorldPosition(p)
    camera.getWorldDirection(f)
    const s = shoreAt(p.x, p.z)
    const t = U.uTime.value
    const u = t / WAVE_PERIOD + s.q
    const near = 1 / (1 + Math.pow(Math.max(0, -s.d - 1) / 9, 2))
    // 砕けた波は、汀線に届く 2.5 秒ほど前から鳴る
    const lead = u + 2.6 / WAVE_PERIOD
    const n = Math.floor(lead)
    const x = (lead - n) * WAVE_PERIOD
    const A = waveAmp(n, s.th)
    const crash = A * smoothstep(0, 0.9, x) * Math.exp(-Math.max(0, x - 1) / 1.5)
    const m = Math.floor(u)
    const tau = u - m
    const B = waveAmp(m, s.th)
    const up = B * (tau < 0.34 ? swashShape(tau) * (1 - tau) : 0)
    const back = B * smoothstep(0.34, 0.5, tau) * (1 - smoothstep(0.75, 1, tau))
    const now = g.ctx.currentTime
    const set = (q: AudioParam, val: number, k = 0.12) => q.setTargetAtTime(val, now, k)
    set(g.roar.gain, 0.34 + 0.2 * near + 0.1 * Math.sin(t * 0.37))
    set(g.crash.gain, crash * (0.2 + 0.95 * near))
    set(g.crashF.frequency, 500 + 2200 * crash * near)
    set(g.hiss.gain, (up * 0.62 + back * 0.22) * near)
    set(g.fizz.gain, (up * 0.16 + back * 0.3) * near * near)
    const gust = 0.55 + 0.3 * Math.sin(t * 0.43) + 0.2 * Math.sin(t * 0.91 + 1.3)
    set(g.leaves.gain, (0.035 + 0.2 * vegetation(p.x, p.z, s.d)) * Math.max(0.1, gust), 0.4)
    // 沖の方角へ寄せる
    set(g.pan.pan, Math.max(-0.7, Math.min(0.7, (-f.z * s.nx + f.x * s.nz) * 0.6)), 0.2)
  })
  return null
}
