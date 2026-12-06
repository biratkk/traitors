// TV-only synthesized cue engine. Call enableTvMissionAudio() from a TV user
// gesture, such as the create, rejoin, or start button. The engine lives
// outside React so that the gesture is not lost while the TV view mounts.
//
// Cues use midrange fundamentals because small TV and tablet speakers roll off
// low frequencies. A limiter catches overlapping voices so the raised level
// does not clip.

const MASTER_VOLUME = 0.9
const ATTACK_SECONDS = 0.012
const RELEASE_SECONDS = 0.09
const HARMONIC_GAIN = 0.26
const LOW_HARMONIC_GAIN = 0.14
const MAX_TONE_GAIN = 0.36
const ATMOSPHERE_GAIN = 0.06
const CUE_START_DELAY = 0.02

// Peak sum of one cue at the master output, including harmonics. Tests keep
// every cue below this value so the limiter only catches rare overlaps.
export const TV_AUDIO_SAFE_PEAK = 0.85

const supported =
  typeof window !== 'undefined' &&
  Boolean(window.AudioContext || window.webkitAudioContext)

let context = null
let master = null
let limiter = null
let atmosphere = null
let atmosphereWanted = false
let preferenceExplicit = false
const cueSources = new Set()
const listeners = new Set()
let snapshot = { supported, ready: false, muted: true, error: '' }

function emit(change) {
  snapshot = { ...snapshot, ...change }
  for (const listener of listeners) listener()
}

function isRunning() {
  return Boolean(context && master && context.state === 'running')
}

function trackCueSource(source) {
  cueSources.add(source)
  source.onended = () => {
    cueSources.delete(source)
    source.disconnect()
  }
}

function stopCueSources() {
  for (const source of cueSources) {
    try {
      source.stop()
    } catch {
      // The source already ended.
    }
  }
  cueSources.clear()
}

function stopAtmosphereNow() {
  if (!atmosphere) return
  const { sources, bus } = atmosphere
  atmosphere = null
  for (const source of sources) {
    try {
      source.stop()
    } catch {
      // The source already ended.
    }
  }
  try {
    bus.disconnect()
  } catch {
    // The context may already be closed.
  }
}

function createNoiseBuffer(duration, kind = 'white') {
  const length = Math.max(1, Math.ceil(context.sampleRate * duration))
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  if (kind === 'brown') {
    let last = 0
    for (let index = 0; index < length; index += 1) {
      const white = Math.random() * 2 - 1
      last = (last + 0.02 * white) / 1.02
      data[index] = Math.max(-1, Math.min(1, last * 3.5))
    }
  } else {
    for (let index = 0; index < length; index += 1) {
      data[index] = Math.random() * 2 - 1
    }
  }
  return buffer
}

function connectOutput() {
  if (typeof context.createDynamicsCompressor === 'function') {
    limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.knee.value = 4
    limiter.ratio.value = 12
    limiter.attack.value = 0.004
    limiter.release.value = 0.22
    master.connect(limiter)
    limiter.connect(context.destination)
    return
  }
  master.connect(context.destination)
}

function ensureAudioGraph() {
  if (context && master) return
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  try {
    context = new AudioContextClass({ latencyHint: 'interactive' })
  } catch {
    context = new AudioContextClass()
  }
  master = context.createGain()
  master.gain.value = MASTER_VOLUME
  connectOutput()
}

function playSilentSample() {
  // Some mobile browsers need a started source inside the user gesture before
  // later scheduled sources are allowed to run.
  try {
    const buffer = context.createBuffer(1, 1, context.sampleRate)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.start(0)
  } catch {
    // The context may not accept a silent source. Normal cues still try.
  }
}

async function resumeContext() {
  if (!context) return false
  if (context.state === 'running') return true
  try {
    await context.resume()
  } catch {
    return false
  }
  return context.state === 'running'
}

function scheduleVoice(amplifier, start, duration, peak) {
  const releaseStart = start + Math.max(ATTACK_SECONDS + 0.02, duration - RELEASE_SECONDS)
  amplifier.gain.setValueAtTime(0.0001, start)
  amplifier.gain.exponentialRampToValueAtTime(
    Math.max(0.0002, peak),
    start + ATTACK_SECONDS,
  )
  amplifier.gain.setValueAtTime(
    Math.max(0.0002, peak * 0.85),
    releaseStart,
  )
  amplifier.gain.exponentialRampToValueAtTime(0.0001, start + duration)
}

function tone(options) {
  if (!isRunning()) return
  const {
    frequency,
    at = 0,
    duration = 0.45,
    type = 'triangle',
    gain = 0.12,
    glideTo,
  } = options
  const start = context.currentTime + CUE_START_DELAY + at
  const peak = Math.min(MAX_TONE_GAIN, Math.max(0.0002, gain))
  const oscillator = context.createOscillator()
  const amplifier = context.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(Math.max(20, frequency), start)
  if (glideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(20, glideTo),
      start + duration,
    )
  }
  scheduleVoice(amplifier, start, duration, peak)
  oscillator.connect(amplifier)
  amplifier.connect(master)
  oscillator.start(start)
  oscillator.stop(start + duration + 0.03)
  trackCueSource(oscillator)

  // Small speakers often cannot reproduce a low fundamental. Add an audible
  // octave (and a quiet twelfth for the deepest cues).
  const harmonicGains =
    frequency < 260
      ? [HARMONIC_GAIN, LOW_HARMONIC_GAIN]
      : frequency < 700
        ? [HARMONIC_GAIN]
        : []
  harmonicGains.forEach((ratio, index) => {
    const harmonic = context.createOscillator()
    const harmonicAmplifier = context.createGain()
    harmonic.type = 'sine'
    harmonic.frequency.setValueAtTime(
      frequency * (index === 0 ? 2 : 3),
      start,
    )
    scheduleVoice(
      harmonicAmplifier,
      start,
      Math.max(ATTACK_SECONDS + 0.03, duration * 0.92),
      peak * ratio,
    )
    harmonic.connect(harmonicAmplifier)
    harmonicAmplifier.connect(master)
    harmonic.start(start)
    harmonic.stop(start + duration * 0.92 + 0.03)
    trackCueSource(harmonic)
  })
}

function noise(options) {
  if (!isRunning()) return
  const {
    at = 0,
    duration = 0.4,
    gain = 0.06,
    frequency = 1000,
    q = 0.9,
    kind = 'white',
  } = options
  const start = context.currentTime + CUE_START_DELAY + at
  const peak = Math.min(MAX_TONE_GAIN, Math.max(0.0002, gain))
  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const amplifier = context.createGain()
  source.buffer = createNoiseBuffer(duration, kind)
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(frequency, start)
  filter.Q.value = q
  scheduleVoice(amplifier, start, duration, peak)
  source.connect(filter)
  filter.connect(amplifier)
  amplifier.connect(master)
  source.start(start)
  source.stop(start + duration + 0.02)
  trackCueSource(source)
}

function toneSpec(frequency, at, duration, gain, type = 'triangle', glideTo) {
  const spec = {
    kind: 'tone',
    frequency,
    at,
    duration,
    gain,
    type,
  }
  if (glideTo) spec.glideTo = glideTo
  return spec
}

function noiseSpec(at, frequency, duration, gain, q = 0.9) {
  return { kind: 'noise', at, frequency, duration, gain, q }
}

const CUE_PLANS = {
  armed: [
    toneSpec(880, 0, 0.14, 0.12),
    toneSpec(1174.66, 0.11, 0.2, 0.11),
  ],
  page: [
    toneSpec(587.33, 0, 0.16, 0.07, 'sine'),
    toneSpec(783.99, 0.1, 0.22, 0.065, 'sine'),
  ],
  mission: [
    toneSpec(523.25, 0, 0.55, 0.13),
    toneSpec(659.25, 0.12, 0.6, 0.12),
    toneSpec(783.99, 0.24, 0.7, 0.11),
    toneSpec(196, 0, 0.8, 0.06, 'sine'),
    noiseSpec(0.05, 900, 0.5, 0.04, 1.2),
  ],
  mission_complete: [
    toneSpec(659.25, 0, 0.4, 0.12),
    toneSpec(783.99, 0.12, 0.45, 0.11),
    toneSpec(1046.5, 0.24, 0.6, 0.1),
  ],
  discussion: [
    toneSpec(523.25, 0, 0.16, 0.1),
    toneSpec(523.25, 0.28, 0.16, 0.1),
    toneSpec(523.25, 0.56, 0.2, 0.1),
  ],
  vote: [
    toneSpec(392, 0, 0.9, 0.13, 'triangle', 261.63),
    toneSpec(261.63, 0.18, 0.9, 0.09),
    noiseSpec(0, 700, 0.6, 0.035, 0.9),
  ],
  revote: [
    toneSpec(523.25, 0, 0.7, 0.1),
    toneSpec(622.25, 0, 0.7, 0.08, 'sine'),
  ],
  defense: [
    toneSpec(174.61, 0, 0.22, 0.11),
    toneSpec(261.63, 0.22, 0.24, 0.1),
    toneSpec(349.23, 0.46, 0.3, 0.09),
    noiseSpec(0, 500, 0.4, 0.045, 0.9),
  ],
  banishment: [
    toneSpec(440, 0, 1.2, 0.13, 'triangle', 220),
    toneSpec(220, 0.15, 1.2, 0.1, 'triangle', 110),
    noiseSpec(0, 300, 1, 0.04, 0.8),
  ],
  revealed: [
    toneSpec(523.25, 0, 0.5, 0.11),
    toneSpec(659.25, 0.12, 0.6, 0.09),
  ],
  'revealed-faithful': [
    toneSpec(523.25, 0, 0.5, 0.12),
    toneSpec(659.25, 0.09, 0.55, 0.11),
    toneSpec(783.99, 0.18, 0.65, 0.1),
    toneSpec(1046.5, 0.27, 0.8, 0.08),
  ],
  'revealed-traitor': [
    toneSpec(311.13, 0, 1, 0.11, 'sawtooth'),
    toneSpec(329.63, 0, 1, 0.09, 'sawtooth'),
    toneSpec(155.56, 0.08, 1.2, 0.09),
    noiseSpec(0, 220, 0.9, 0.04, 0.7),
  ],
  night: [
    toneSpec(220, 0, 1.8, 0.1, 'sine', 164.81),
    toneSpec(110, 0.1, 1.8, 0.09, 'sine'),
    noiseSpec(0.1, 620, 1.6, 0.05, 0.8),
  ],
  blindfold: [
    toneSpec(196, 0, 0.25, 0.13),
    noiseSpec(0.04, 1400, 0.35, 0.06, 1.2),
    toneSpec(261.63, 0.18, 0.35, 0.08),
  ],
  morning: [
    toneSpec(523.25, 0, 0.4, 0.12),
    toneSpec(659.25, 0.1, 0.45, 0.11),
    toneSpec(783.99, 0.2, 0.5, 0.1),
    toneSpec(1046.5, 0.3, 0.75, 0.09),
  ],
  ready: [
    toneSpec(523.25, 0, 0.4, 0.1),
    toneSpec(659.25, 0.1, 0.5, 0.09),
  ],
  finale: [
    toneSpec(261.63, 0, 1.2, 0.12),
    toneSpec(392, 0.18, 1.1, 0.1),
    toneSpec(523.25, 0.36, 1.4, 0.09),
    noiseSpec(0.1, 300, 1.4, 0.035, 0.7),
  ],
  'finale-faithful': [
    toneSpec(392, 0, 0.6, 0.12),
    toneSpec(523.25, 0.12, 0.7, 0.11),
    toneSpec(659.25, 0.24, 0.8, 0.1),
    toneSpec(783.99, 0.36, 1, 0.09),
  ],
  'finale-traitor': [
    toneSpec(233.08, 0, 1.2, 0.11, 'sawtooth'),
    toneSpec(246.94, 0, 1.2, 0.09, 'sawtooth'),
    toneSpec(116.54, 0.1, 1.5, 0.1),
    noiseSpec(0, 180, 0.8, 0.04, 0.6),
  ],
  study: [
    toneSpec(783.99, 0, 0.22, 0.12),
    toneSpec(987.77, 0.16, 0.26, 0.11),
    toneSpec(1046.5, 0.36, 0.35, 0.1),
    noiseSpec(0, 1200, 0.2, 0.03, 1.5),
  ],
  build: [
    toneSpec(659.25, 0, 0.2, 0.12),
    toneSpec(880, 0.12, 0.24, 0.11),
    toneSpec(1046.5, 0.24, 0.35, 0.1),
  ],
  time: [
    toneSpec(783.99, 0, 0.3, 0.11),
    toneSpec(659.25, 0.16, 0.35, 0.1),
    toneSpec(523.25, 0.32, 0.45, 0.09),
  ],
  warning: [
    toneSpec(880, 0, 0.1, 0.11),
    toneSpec(880, 0.18, 0.12, 0.1),
  ],
  test: [
    toneSpec(523.25, 0, 0.3, 0.12),
    toneSpec(659.25, 0.12, 0.35, 0.11),
    toneSpec(783.99, 0.24, 0.4, 0.1),
    toneSpec(1046.5, 0.36, 0.6, 0.09),
  ],
}

export function tvMissionCuePlan(cue) {
  return CUE_PLANS[cue] ?? null
}

function estimateVoiceGain(voice) {
  if (voice.kind === 'noise') return voice.gain
  const ratios =
    voice.frequency < 260
      ? [HARMONIC_GAIN, LOW_HARMONIC_GAIN]
      : voice.frequency < 700
        ? [HARMONIC_GAIN]
        : []
  return voice.gain + ratios.reduce((sum, ratio) => sum + voice.gain * ratio, 0)
}

export function estimateTvMissionCuePeak(cue) {
  const plan = tvMissionCuePlan(cue)
  if (!plan) return 0
  const end = Math.max(...plan.map((voice) => voice.at + voice.duration), 0)
  let peak = 0
  for (let time = 0; time <= end; time += 0.01) {
    let level = 0
    for (const voice of plan) {
      if (time < voice.at || time > voice.at + voice.duration) continue
      level += estimateVoiceGain(voice)
    }
    peak = Math.max(peak, level)
  }
  return peak * MASTER_VOLUME
}

function startCue(cue) {
  if (!isRunning()) return false
  const plan = tvMissionCuePlan(cue)
  if (!plan) return false
  stopCueSources()
  for (const voice of plan) {
    if (voice.kind === 'noise') {
      noise(voice)
    } else {
      tone(voice)
    }
  }
  return true
}

function startAtmosphere() {
  if (!atmosphereWanted || snapshot.muted || !isRunning() || atmosphere) return
  const now = context.currentTime
  const bus = context.createGain()
  bus.gain.setValueAtTime(0.0001, now)
  bus.gain.exponentialRampToValueAtTime(ATMOSPHERE_GAIN, now + 0.9)
  bus.connect(master)
  const sources = []

  const noiseSource = context.createBufferSource()
  const filter = context.createBiquadFilter()
  noiseSource.buffer = createNoiseBuffer(4, 'brown')
  noiseSource.loop = true
  filter.type = 'lowpass'
  filter.frequency.value = 380
  filter.Q.value = 0.6
  noiseSource.connect(filter)
  filter.connect(bus)
  noiseSource.start(now)
  sources.push(noiseSource)

  for (const frequency of [110, 164.81]) {
    const oscillator = context.createOscillator()
    const amplifier = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    amplifier.gain.value = 0.34
    oscillator.connect(amplifier)
    amplifier.connect(bus)
    oscillator.start(now)
    sources.push(oscillator)
  }

  atmosphere = { bus, sources }
}

export function subscribeTvMissionAudio(listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getTvMissionAudioSnapshot() {
  return snapshot
}

export async function enableTvMissionAudio() {
  if (!supported) {
    emit({ error: 'This browser cannot play the TV sound.' })
    return false
  }
  const wasReady = snapshot.ready
  const shouldUnmute = !preferenceExplicit || !snapshot.muted
  try {
    ensureAudioGraph()
    playSilentSample()
    if (!(await resumeContext())) {
      emit({
        ready: false,
        error: 'The browser did not start the TV sound. Press Enable sound again.',
      })
      return false
    }
    if (!context || !master) return false
    master.gain.cancelScheduledValues(context.currentTime)
    master.gain.setValueAtTime(
      shouldUnmute ? MASTER_VOLUME : 0,
      context.currentTime,
    )
    emit({ ready: true, muted: !shouldUnmute, error: '' })
    if (shouldUnmute) {
      if (!wasReady) startCue('armed')
      startAtmosphere()
    }
    return true
  } catch (error) {
    emit({
      ready: false,
      error: error.message || 'Could not start the TV sound.',
    })
    return false
  }
}

export async function resumeTvMissionAudio() {
  if (!context) return false
  if (context.state === 'running') {
    if (!snapshot.ready) emit({ ready: true })
    return true
  }
  if (!(await resumeContext())) return false
  emit({ ready: true })
  return true
}

export async function toggleTvMissionAudio() {
  if (!snapshot.ready) return enableTvMissionAudio()
  if (!snapshot.muted) {
    stopCueSources()
    stopAtmosphereNow()
    preferenceExplicit = true
    if (context && master) {
      master.gain.cancelScheduledValues(context.currentTime)
      master.gain.setValueAtTime(0, context.currentTime)
    }
    emit({ muted: true })
    return false
  }
  if (!(await resumeContext())) {
    emit({ error: 'The browser did not restart the TV sound.' })
    return false
  }
  preferenceExplicit = true
  master.gain.cancelScheduledValues(context.currentTime)
  master.gain.setValueAtTime(MASTER_VOLUME, context.currentTime)
  emit({ muted: false, error: '' })
  startCue('armed')
  startAtmosphere()
  return true
}

export function stopTvMissionAudio() {
  stopCueSources()
  stopAtmosphereNow()
  atmosphereWanted = false
  preferenceExplicit = false
  const closing = context
  if (context && master) {
    master.gain.cancelScheduledValues(context.currentTime)
    master.gain.setValueAtTime(0, context.currentTime)
  }
  context = null
  master = null
  limiter = null
  if (closing && typeof closing.close === 'function') {
    Promise.resolve(closing.close()).catch(() => {
      // The context is already closing, or the test fake has no close.
    })
  }
  emit({ ready: false, muted: true, error: '' })
}

export function setTvNightAtmosphere(active) {
  atmosphereWanted = Boolean(active)
  if (atmosphereWanted) {
    startAtmosphere()
  } else {
    stopAtmosphereNow()
  }
}

export function playTvMissionCue(cue) {
  if (!snapshot.ready || snapshot.muted) return false
  if (!isRunning()) return false
  return startCue(cue)
}
