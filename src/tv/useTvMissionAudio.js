import { useEffect, useRef, useSyncExternalStore } from 'react'
import {
  enableTvMissionAudio,
  getTvMissionAudioSnapshot,
  playTvMissionCue,
  resumeTvMissionAudio,
  setTvNightAtmosphere,
  stopTvMissionAudio,
  subscribeTvMissionAudio,
  toggleTvMissionAudio,
} from './tvMissionAudioEngine.js'

function cueForPhase(phase, revealedRole, winner) {
  if (phase === 'finale') {
    if (winner === 'faithful') return 'finale-faithful'
    if (winner === 'traitor') return 'finale-traitor'
    return 'finale'
  }
  if (phase === 'revealed') {
    if (revealedRole === 'traitor') return 'revealed-traitor'
    if (revealedRole === 'faithful') return 'revealed-faithful'
    return 'revealed'
  }
  if (
    [
      'mission',
      'mission_complete',
      'discussion',
      'vote',
      'revote',
      'defense',
      'banishment',
      'night',
      'blindfold',
      'morning',
      'ready',
    ].includes(phase)
  ) {
    return phase
  }
  return null
}

export function useTvMissionAudio(game) {
  const audio = useSyncExternalStore(
    subscribeTvMissionAudio,
    getTvMissionAudioSnapshot,
    getTvMissionAudioSnapshot,
  )
  const previousSignature = useRef(null)
  const onTv = Boolean(game)

  useEffect(() => {
    // A TV can join before the browser grants audio. Retry on the first TV
    // pointer or key gesture, and resume if the browser suspends the context.
    if (!onTv) return undefined
    function onGesture(event) {
      // The sound buttons unlock and resume themselves from their own click.
      // Skipping them keeps one gesture from racing two enable calls.
      if (event?.target?.closest?.('.tv-audio-controls')) return
      const current = getTvMissionAudioSnapshot()
      if (!current.ready) {
        enableTvMissionAudio()
        return
      }
      resumeTvMissionAudio()
    }
    function onVisible() {
      if (document.visibilityState === 'visible') resumeTvMissionAudio()
    }
    document.addEventListener('pointerdown', onGesture, true)
    document.addEventListener('keydown', onGesture, true)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('pointerdown', onGesture, true)
      document.removeEventListener('keydown', onGesture, true)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [onTv])

  useEffect(() => {
    const signature = `${game?.phase ?? ''}:${game?.missionNumber ?? 1}:${
      game?.revealedRole ?? ''
    }:${game?.defender ?? ''}:${game?.winner ?? ''}`
    const previous = previousSignature.current
    previousSignature.current = signature
    if (previous === null || previous === signature) return
    if (!audio.ready || audio.muted) return
    const cue = cueForPhase(game?.phase, game?.revealedRole, game?.winner)
    if (cue) playTvMissionCue(cue)
  }, [
    game?.phase,
    game?.missionNumber,
    game?.revealedRole,
    game?.defender,
    game?.winner,
    audio.ready,
    audio.muted,
  ])

  useEffect(() => {
    if (!onTv) {
      setTvNightAtmosphere(false)
      return
    }
    setTvNightAtmosphere(
      game?.phase === 'night' || game?.phase === 'blindfold',
    )
  }, [game?.phase, onTv])

  useEffect(() => () => stopTvMissionAudio(), [])

  return {
    ...audio,
    enable: enableTvMissionAudio,
    toggle: toggleTvMissionAudio,
    stop: stopTvMissionAudio,
    play: playTvMissionCue,
  }
}
