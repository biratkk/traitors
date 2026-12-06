import { useEffect, useRef, useSyncExternalStore } from 'react'
import {
  enableTvMissionAudio,
  getTvMissionAudioSnapshot,
  playTvMissionCue,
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

  useEffect(() => () => stopTvMissionAudio(), [])

  return {
    ...audio,
    enable: enableTvMissionAudio,
    toggle: toggleTvMissionAudio,
    stop: stopTvMissionAudio,
  }
}
