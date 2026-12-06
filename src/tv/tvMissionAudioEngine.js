// TV-only synthesized cue engine. Call enableTvMissionAudio() from a TV user
// gesture, such as the create, rejoin, or start button. The engine lives
// outside React so that the gesture is not lost while the TV view mounts.

const MASTER_VOLUME = 0.5
const CUE_GAIN = 1.5

const supported =
  typeof window !== 'undefined' &&
  Boolean(window.AudioContext || window.webkitAudioContext)

let context = null
let master = null
let preferenceExplicit = false
const sources = new Set()
const listeners = new Set()
let snapshot = { supported, ready: false, muted: true, error: '' }

function emit(change) {
  snapshot = { ...snapshot, ...change }
  for (const listener of listeners) listener()
}

function stopCueSources() {
  for (const source of sources) {
    try {
      source.stop()
    } catch {
      // The source already ended.
    }
  }
  sources.clear()
}

function stopSources() {
  stopCueSources()
  if (context && master) {
    master.gain.cancelScheduledValues(context.currentTime)
    master.gain.setValueAtTime(0, context.currentTime)
  }
}

function tone(options) {
  if (!context || !master || context.state !== 'running') return
  const {
    frequency,
    at = 0,
    duration = 0.6,
    type = 'sine',
    gain = 0.1,
    glideTo,
  } = options
  const start = context.currentTime + at
  const level = Math.min(0.35, gain * CUE_GAIN)
  const oscillator = context.createOscillator()
  const amplifier = context.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, start)
  if (glideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(20, glideTo),
      start + duration,
    )
  }
  amplifier.gain.setValueAtTime(0.0001, start)
  amplifier.gain.exponentialRampToValueAtTime(level, start + 0.02)
  amplifier.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  oscillator.connect(amplifier)
  amplifier.connect(master)
  oscillator.start(start)
  oscillator.stop(start + duration + 0.05)
  sources.add(oscillator)
  oscillator.onended = () => {
    sources.delete(oscillator)
    amplifier.disconnect()
  }

  if (frequency < 700) {
    const harmonic = context.createOscillator()
    const harmonicAmplifier = context.createGain()
    harmonic.type = 'sine'
    harmonic.frequency.setValueAtTime(frequency * 2, start)
    harmonicAmplifier.gain.setValueAtTime(0.0001, start)
    harmonicAmplifier.gain.exponentialRampToValueAtTime(
      level * 0.18,
      start + 0.02,
    )
    harmonicAmplifier.gain.exponentialRampToValueAtTime(
      0.0001,
      start + duration,
    )
    harmonic.connect(harmonicAmplifier)
    harmonicAmplifier.connect(master)
    harmonic.start(start)
    harmonic.stop(start + duration + 0.05)
    sources.add(harmonic)
    harmonic.onended = () => {
      sources.delete(harmonic)
      harmonicAmplifier.disconnect()
    }
  }
}

function noise(options) {
  if (!context || !master || context.state !== 'running') return
  const {
    at = 0,
    duration = 0.5,
    gain = 0.05,
    frequency = 800,
    q = 0.9,
  } = options
  const start = context.currentTime + at
  const level = Math.min(0.3, gain * CUE_GAIN)
  const buffer = context.createBuffer(
    1,
    Math.ceil(context.sampleRate * duration),
    context.sampleRate,
  )
  const data = buffer.getChannelData(0)
  for (let index = 0; index < data.length; index += 1) {
    data[index] = Math.random() * 2 - 1
  }
  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const amplifier = context.createGain()
  source.buffer = buffer
  filter.type = 'bandpass'
  filter.frequency.value = frequency
  filter.Q.value = q
  amplifier.gain.setValueAtTime(0.0001, start)
  amplifier.gain.exponentialRampToValueAtTime(level, start + 0.04)
  amplifier.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  source.connect(filter)
  filter.connect(amplifier)
  amplifier.connect(master)
  source.start(start)
  source.stop(start + duration + 0.02)
  sources.add(source)
  source.onended = () => {
    sources.delete(source)
    amplifier.disconnect()
    filter.disconnect()
  }
}

function playCue(cue) {
  switch (cue) {
    case 'armed':
      tone({ frequency: 660, duration: 0.16, gain: 0.05 })
      tone({ frequency: 880, at: 0.1, duration: 0.2, gain: 0.04 })
      break
    case 'mission':
      tone({
        frequency: 174.61,
        duration: 1.1,
        gain: 0.08,
        type: 'triangle',
      })
      tone({
        frequency: 220,
        at: 0.16,
        duration: 1.1,
        gain: 0.07,
        type: 'triangle',
      })
      tone({ frequency: 261.63, at: 0.32, duration: 1.2, gain: 0.05 })
      break
    case 'mission_complete':
      tone({ frequency: 392, duration: 0.7, gain: 0.06 })
      tone({ frequency: 493.88, at: 0.1, duration: 0.8, gain: 0.05 })
      tone({ frequency: 587.33, at: 0.2, duration: 1, gain: 0.045 })
      break
    case 'discussion':
      for (let index = 0; index < 3; index += 1) {
        tone({
          frequency: 293.66,
          at: index * 0.26,
          duration: 0.16,
          gain: 0.04,
          type: 'triangle',
        })
      }
      break
    case 'vote':
      tone({
        frequency: 196,
        duration: 1.1,
        gain: 0.08,
        glideTo: 130.81,
        type: 'triangle',
      })
      break
    case 'revote':
      tone({
        frequency: 261.63,
        duration: 1,
        gain: 0.05,
        type: 'triangle',
      })
      tone({
        frequency: 369.99,
        duration: 1,
        gain: 0.05,
        type: 'triangle',
      })
      break
    case 'defense':
      tone({ frequency: 92, duration: 0.18, gain: 0.14 })
      tone({ frequency: 82, at: 0.24, duration: 0.2, gain: 0.11 })
      break
    case 'banishment':
      tone({
        frequency: 220,
        duration: 1.3,
        gain: 0.07,
        glideTo: 110,
        type: 'triangle',
      })
      break
    case 'revealed':
      tone({ frequency: 329.63, duration: 0.9, gain: 0.055 })
      break
    case 'revealed-faithful':
      tone({ frequency: 523.25, duration: 0.6, gain: 0.055 })
      tone({ frequency: 659.25, at: 0.09, duration: 0.7, gain: 0.05 })
      tone({ frequency: 783.99, at: 0.18, duration: 0.9, gain: 0.045 })
      break
    case 'revealed-traitor':
      tone({
        frequency: 196,
        duration: 1,
        gain: 0.06,
        type: 'sawtooth',
      })
      tone({
        frequency: 207.65,
        duration: 1,
        gain: 0.045,
        type: 'sawtooth',
      })
      tone({
        frequency: 98,
        at: 0.08,
        duration: 1.2,
        gain: 0.06,
        type: 'triangle',
      })
      break
    case 'night':
      tone({ frequency: 220, duration: 1.8, gain: 0.06, glideTo: 110 })
      noise({ frequency: 420, duration: 1.4, gain: 0.035 })
      break
    case 'blindfold':
      tone({ frequency: 82, duration: 0.22, gain: 0.13 })
      noise({
        at: 0.05,
        frequency: 1800,
        duration: 0.3,
        gain: 0.045,
        q: 1.4,
      })
      break
    case 'morning':
      tone({ frequency: 523.25, duration: 0.5, gain: 0.05 })
      tone({ frequency: 659.25, at: 0.08, duration: 0.6, gain: 0.045 })
      tone({ frequency: 783.99, at: 0.16, duration: 0.7, gain: 0.04 })
      tone({ frequency: 1046.5, at: 0.24, duration: 0.9, gain: 0.028 })
      break
    case 'ready':
      tone({ frequency: 261.63, duration: 0.5, gain: 0.05 })
      tone({ frequency: 329.63, at: 0.1, duration: 0.6, gain: 0.04 })
      break
    case 'finale':
      tone({
        frequency: 130.81,
        duration: 1.6,
        gain: 0.09,
        type: 'triangle',
      })
      tone({ frequency: 196, at: 0.18, duration: 1.1, gain: 0.06 })
      tone({ frequency: 261.63, at: 0.36, duration: 1.4, gain: 0.05 })
      break
    case 'finale-faithful':
      tone({ frequency: 392, duration: 0.8, gain: 0.07 })
      tone({ frequency: 523.25, at: 0.12, duration: 0.9, gain: 0.06 })
      tone({ frequency: 659.25, at: 0.24, duration: 1.1, gain: 0.05 })
      tone({ frequency: 783.99, at: 0.36, duration: 1.4, gain: 0.04 })
      break
    case 'finale-traitor':
      tone({
        frequency: 146.83,
        duration: 1.4,
        gain: 0.09,
        type: 'sawtooth',
      })
      tone({
        frequency: 155.56,
        duration: 1.4,
        gain: 0.06,
        type: 'sawtooth',
      })
      tone({ frequency: 73.42, at: 0.1, duration: 1.8, gain: 0.08 })
      break
    default:
      break
  }
}

function startCue(cue) {
  if (!context || !master || context.state !== 'running') return
  stopCueSources()
  playCue(cue)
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
  try {
    const wasReady = snapshot.ready
    const shouldUnmute = !preferenceExplicit || !snapshot.muted
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!context) context = new AudioContextClass()
    if (!master) {
      master = context.createGain()
      master.gain.value = MASTER_VOLUME
      master.connect(context.destination)
    }
    await context.resume()
    master.gain.cancelScheduledValues(context.currentTime)
    master.gain.setValueAtTime(
      shouldUnmute ? MASTER_VOLUME : 0,
      context.currentTime,
    )
    emit({ ready: true, muted: !shouldUnmute, error: '' })
    if (shouldUnmute && !wasReady) startCue('armed')
    return true
  } catch (error) {
    emit({
      ready: false,
      error: error.message || 'Could not start the TV sound.',
    })
    return false
  }
}

export async function toggleTvMissionAudio() {
  if (!snapshot.ready) return enableTvMissionAudio()
  if (!snapshot.muted) {
    stopCueSources()
    preferenceExplicit = true
    if (context && master) {
      master.gain.cancelScheduledValues(context.currentTime)
      master.gain.setValueAtTime(0, context.currentTime)
    }
    emit({ muted: true })
    return false
  }
  try {
    await context.resume()
  } catch {
    // Keep the muted state if the browser refuses to resume.
    return false
  }
  preferenceExplicit = true
  master.gain.cancelScheduledValues(context.currentTime)
  master.gain.setValueAtTime(MASTER_VOLUME, context.currentTime)
  emit({ muted: false, error: '' })
  startCue('armed')
  return true
}

export function stopTvMissionAudio() {
  stopSources()
  preferenceExplicit = false
  emit({ muted: true })
}

export function playTvMissionCue(cue) {
  if (!snapshot.ready || snapshot.muted) return
  startCue(cue)
}
