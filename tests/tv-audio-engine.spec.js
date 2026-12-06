import { test, expect } from '@playwright/test'
import {
  TV_AUDIO_SAFE_PEAK,
  estimateTvMissionCuePeak,
  tvMissionCuePlan,
} from '../src/tv/tvMissionAudioEngine.js'

// These checks run in Node. They do not need a browser or a sound device.
const PHASE_CUES = [
  'armed',
  'mission',
  'mission_complete',
  'discussion',
  'vote',
  'revote',
  'defense',
  'banishment',
  'revealed',
  'revealed-faithful',
  'revealed-traitor',
  'night',
  'blindfold',
  'morning',
  'ready',
  'finale',
  'finale-faithful',
  'finale-traitor',
]

const ACTIVITY_CUES = ['page', 'study', 'build', 'time', 'warning', 'test']
const ALL_CUES = [...PHASE_CUES, ...ACTIVITY_CUES]

test.describe('TV cue plans', () => {
  test('every TV cue has voices and a safe audible peak', () => {
    for (const cue of ALL_CUES) {
      const plan = tvMissionCuePlan(cue)
      expect(plan, cue).not.toBeNull()
      expect(plan.length, cue).toBeGreaterThan(0)
      const peak = estimateTvMissionCuePeak(cue)
      expect(peak, cue).toBeGreaterThan(0.08)
      expect(peak, cue).toBeLessThanOrEqual(TV_AUDIO_SAFE_PEAK)
    }
  })

  test('each cue reaches the midrange that small TV speakers can play', () => {
    for (const cue of ALL_CUES) {
      const plan = tvMissionCuePlan(cue)
      const reachesMidrange = plan.some(
        (voice) =>
          voice.kind === 'noise' ||
          voice.frequency >= 400 ||
          voice.frequency * 2 >= 400,
      )
      expect(reachesMidrange, cue).toBe(true)
    }
  })

  test('key phase cues are louder than the old low-frequency cues', () => {
    expect(estimateTvMissionCuePeak('mission')).toBeGreaterThan(0.3)
    expect(estimateTvMissionCuePeak('morning')).toBeGreaterThan(0.3)
    expect(estimateTvMissionCuePeak('test')).toBeGreaterThan(0.3)
  })

  test('an unknown cue has no plan and no signal', () => {
    expect(tvMissionCuePlan('not-a-cue')).toBeNull()
    expect(estimateTvMissionCuePeak('not-a-cue')).toBe(0)
  })
})
