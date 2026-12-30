import type { Cue } from '../shared/protocol'
import { get, keep } from './preferences'

// All effects use a local noise buffer and start after a user gesture.
let context: AudioContext | undefined
let noise: AudioBuffer | undefined
let output: GainNode | undefined
let muted = get('silent') === '1'
let playing = false
let stopDraft: (() => void) | undefined

// A faint current of air between turns. Slowly vary the cutoff of filtered
// noise, with no audible pitched oscillator or media downloads.
function draft(ctx: AudioContext, buffer: AudioBuffer, bus: GainNode) {
  const wind = ctx.createBufferSource()
  const air = ctx.createBiquadFilter()
  const level = ctx.createGain()
  const swell = ctx.createOscillator()
  const depth = ctx.createGain()
  wind.buffer = buffer
  wind.loop = true
  wind.playbackRate.value = 0.39
  air.type = 'lowpass'
  air.frequency.value = 265
  air.Q.value = 1.5
  swell.frequency.value = 0.066
  depth.gain.value = 134
  swell.connect(depth).connect(air.frequency)
  wind.connect(air).connect(level).connect(bus)
  level.gain.value = 0
  level.gain.setTargetAtTime(0.096, ctx.currentTime, 0.56)
  wind.start()
  swell.start()
  return () => {
    level.gain.setTargetAtTime(0, ctx.currentTime, 0.045)
    wind.stop(ctx.currentTime + 0.24)
    swell.stop(ctx.currentTime + 0.24)
  }
}

function syncRoom() {
  if (!playing || document.hidden || muted) {
    stopDraft?.()
    stopDraft = undefined
  } else if (!stopDraft && context && output && noise) {
    stopDraft = draft(context, noise, output)
  }
}

export function roomSound(active: boolean) {
  playing = active
  syncRoom()
}

export function unlockAudio() {
  if (muted || !window.AudioContext) return
  if (!context) {
    context = new AudioContext()
    output = context.createGain()
    output.gain.value = 0.32
    const limiter = context.createDynamicsCompressor()
    output.connect(limiter).connect(context.destination)
    noise = context.createBuffer(1, Math.ceil(context.sampleRate * 1.8), context.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    document.addEventListener('visibilitychange', syncRoom)
    syncRoom()
  }
  if (context.state === 'suspended') void context.resume().catch(() => {})
}
export const isMuted = () => muted
export function setMuted(enabled: boolean) {
  muted = enabled
  keep('silent', muted ? '1' : '0')
  if (!muted) unlockAudio()
  if (output && context) output.gain.setTargetAtTime(muted ? 0 : 0.32, context.currentTime, 0.02)
  syncRoom()
}
function rustle(freq: number, duration: number, strength: number, delay = 0, end = freq * 0.6) {
  if (!context || !noise || !output || muted) return
  const t = context.currentTime + delay
  const src = context.createBufferSource(),
    band = context.createBiquadFilter(),
    gain = context.createGain()
  src.buffer = noise
  band.type = 'bandpass'
  band.frequency.setValueAtTime(freq, t)
  band.frequency.exponentialRampToValueAtTime(end, t + duration)
  band.Q.value = 0.8
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(strength, t + Math.min(0.03, duration / 8))
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  src.connect(band).connect(gain).connect(output)
  src.start(t, Math.random() * 0.12)
  src.stop(t + duration)
}
function impact(freq: number, duration: number, strength: number, delay = 0) {
  if (!context || !output || muted) return
  const t = context.currentTime + delay
  const osc = context.createOscillator(),
    gain = context.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq, t)
  osc.frequency.exponentialRampToValueAtTime(Math.max(25, freq * 0.26), t + duration * 0.65)
  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(strength, t + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  osc.connect(gain).connect(output)
  osc.start(t)
  osc.stop(t + duration)
}
export function tapSound() {
  rustle(2600, 0.075, 0.34)
  impact(290, 0.085, 0.29)
}
export function soundFor(cue: Cue) {
  if (muted) return
  switch (cue.kind) {
    case 'start':
      for (let i = 0; i < 6; i++) rustle(1800 + (i % 2) * 700, 0.18, 0.4, i * 0.078)
      break
    case 'draw':
    case 'taken':
      rustle(1200, 0.43, 0.48, 0, 5500)
      rustle(4100, 0.15, 0.36, 0.22)
      impact(230, 0.15, 0.5, 0.23)
      break
    case 'play':
    case 'placed':
      rustle(3600, 0.3, 0.55)
      impact(195, 0.29, 0.6, 0.12)
      break
    case 'cancel':
    case 'veto':
      rustle(2200, 0.25, 0.7)
      impact(340, 0.42, 0.65)
      break
    case 'danger':
      impact(95, 0.58, 0.75)
      impact(103, 0.45, 0.56, 0.24)
      rustle(4800, 0.8, 0.26, 0.08)
      break
    case 'explosion':
      rustle(4800, 0.3, 0.6)
      rustle(2100, 1.52, 2, 0.18, 65)
      impact(149, 1.3, 1.25, 0.19)
      rustle(120, 1.5, 2.1, 0.22, 39)
      break
    case 'defuse':
      rustle(3200, 0.14, 0.64, 0.2)
      rustle(7500, 0.26, 0.71, 0.28)
      impact(580, 0.09, 0.49, 0.28)
      break
    case 'effect':
      if (cue.played) rustle(3600, 0.18, 0.45)
      if (cue.action === 'shuffle') {
        for (let i = 0; i < 15; i++) rustle(1900 + Math.random() * 3100, 0.19, 0.38, 0.12 + i * 0.047)
      } else if (cue.action === 'attack') {
        for (let i = 0; i < 3; i++) rustle(4800, 0.37, 0.86, i * 0.07, 210)
        impact(148, 0.53, 0.85, 0.14)
      } else rustle(520, 0.85, 0.51, 0, 3400)
      break
    case 'seen':
      rustle(1300, 0.31, 0.44)
  }
}
