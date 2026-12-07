import { useState } from 'react'
import { Play, Volume2, VolumeX } from 'lucide-react'
import type { TvAudio } from '../gameTypes.ts'
import './tv-audio-controls.css'

// Visible TV sound controls. The Test sound button is also the gesture that
// unlocks audio on browsers that block sound until a user action.
export function TVAudioControls({ audio }: { audio: TvAudio }) {
  const [busy, setBusy] = useState(false)

  if (!audio.supported) {
    return (
      <div className="tv-audio-controls" role="group" aria-label="TV sound">
        <p className="tv-audio-error-inline" role="alert">
          This browser cannot play the TV sound.
        </p>
      </div>
    )
  }

  const needsEnable = !audio.ready
  const muted = !needsEnable && audio.muted

  async function withBusy(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  function testSound() {
    withBusy(async () => {
      // Always resume from the real click. The context may be suspended even
      // when the snapshot says sound is ready (sleep, browser policy).
      const ready = await audio.enable()
      if (ready) audio.play('test')
    })
  }

  function toggleMute() {
    withBusy(async () => {
      await audio.toggle()
    })
  }

  return (
    <div className="tv-audio-controls" role="group" aria-label="TV sound">
      <button
        type="button"
        className="tv-audio-test"
        onClick={testSound}
        disabled={busy || muted}
        aria-label={needsEnable ? 'Enable TV sound' : 'Test TV sound'}
        title={muted ? 'Unmute to test sound' : undefined}
      >
        <Play aria-hidden="true" />
        {needsEnable ? 'Enable sound' : 'Test sound'}
      </button>
      <button
        type="button"
        className="tv-audio-mute"
        aria-pressed={audio.muted}
        aria-label="TV sound"
        title={audio.muted ? 'Unmute TV sound' : 'Mute TV sound'}
        onClick={toggleMute}
        disabled={busy}
      >
        {audio.muted ? (
          <VolumeX aria-hidden="true" />
        ) : (
          <Volume2 aria-hidden="true" />
        )}
      </button>
      {audio.error ? (
        <p className="tv-audio-error-inline" role="alert">
          {audio.error}
        </p>
      ) : null}
    </div>
  )
}
