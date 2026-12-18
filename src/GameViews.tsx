import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import {
  Eye,
  EyeOff,
  LogOut,
  ShieldCheck,
  SkipForward,
} from 'lucide-react'
import './player-view.css'
import { TVAudioControls } from './tv/TVAudioControls.tsx'
import {
  LEDGER_LETTERS,
  MISSION_CYCLE,
  MISSION_PAGE_COUNT,
} from './tv/missions.js'
import { TVMissionPageNav, TVMissionStage } from './tv/TVMissionStage.tsx'
import { playerColor } from './playerColors.ts'
import type {
  Connection,
  GamePhase,
  GameState,
  Player,
  Session,
  TvAudio,
  TvCommand,
} from './gameTypes.ts'

interface PhaseMessage {
  title: string
  detail: string
}

function useCountdown(game: GameState): string | null {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  if (!game.phaseEndsAt || !game.serverTime || now === null) return null
  const remaining = Math.max(
    0,
    Date.parse(game.phaseEndsAt) -
      Date.parse(game.serverTime) -
      Math.max(0, now - game.receivedAt),
  )
  const seconds = Math.ceil(remaining / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function phaseMessage(game: GameState): PhaseMessage {
  switch (game.phase) {
    case 'lobby':
      return {
        title: 'Welcome to the game',
        detail:
          'Players join with the room code. Set the number of traitors to start.',
      }
    case 'ready':
      return {
        title: 'Roles are assigned',
        detail: game.autoFlow
          ? 'The first mission starts automatically.'
          : 'Use Start next mission when everyone is ready.',
      }
    case 'mission':
      return {
        title: 'Mission in progress',
        detail:
          'Follow the briefing on this screen. The group runs the activity and agrees a score.',
      }
    case 'mission_complete':
      return {
        title: 'Mission complete',
        detail: game.autoFlow
          ? 'The round table starts automatically.'
          : 'Use Start round table when everyone is ready.',
      }
    case 'discussion':
      return {
        title: 'The round table',
        detail: 'Discuss who should be banished. The vote opens when the timer ends.',
      }
    case 'vote':
      return {
        title: 'Cast your vote',
        detail: `${game.received ?? 0} of ${game.eligible ?? 0} votes received. Choose who to banish on your phone.`,
      }
    case 'defense':
      return {
        title: `${game.defender || 'The tied player'}, defend yourself`,
        detail: 'You have one minute to speak.',
      }
    case 'revote':
      return {
        title: 'Vote again',
        detail: `Choose between the tied players: ${game.candidates.map((player) => player.name).join(', ')}.`,
      }
    case 'banishment':
      return {
        title: `${game.selectedPlayer}, please stand`,
        detail: 'Read the private prompt on your phone, then reveal your role.',
      }
    case 'revealed':
      return {
        title: `${game.selectedPlayer} was a ${game.revealedRole === 'traitor' ? 'Traitor' : 'Faithful'}`,
        detail: game.autoFlow
          ? 'The night begins automatically.'
          : 'Use Let the night begin when everyone is ready.',
      }
    case 'night':
      return {
        title: 'Night has fallen',
        detail:
          'Everyone, put on your blindfold. Once everyone is blindfolded, traitors may remove theirs and choose a victim.',
      }
    case 'blindfold':
      return {
        title: 'Traitors, cover your eyes',
        detail: 'Put your blindfolds back on. Everyone else, keep yours on.',
      }
    case 'morning':
      return {
        title: 'An empty seat at breakfast',
        detail: `A new day has dawned, but not everyone made it to breakfast. ${game.selectedPlayer} was murdered.${game.autoFlow ? ' The next mission starts automatically.' : ''}`,
      }
    case 'finale':
      return {
        title:
          game.winner === 'faithful'
            ? 'The faithful win'
            : game.winner === 'traitor'
              ? 'The traitors win'
              : 'The game is over',
        detail: 'Leave to start a new game.',
      }
    default:
      return { title: 'Waiting for the game', detail: '' }
  }
}

interface PlayerTokenProps {
  id: string
  name: string
  className?: string
}

function PlayerToken({ id, name, className = '' }: PlayerTokenProps) {
  return (
    <span
      className={`player-token${className ? ` ${className}` : ''}`}
      style={{ '--player-color': playerColor(id) } as CSSProperties}
      data-player-id={id}
      aria-hidden="true"
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

function PlayerList({ players }: { players: Player[] }) {
  return (
    <div
      className={`status-list${players.length > 8 ? ' is-crowded' : ''}`}
    >
      {players.map((player) => (
        <div
          className={`status-card ${player.status === 'alive' ? 'status-alive-card' : 'status-out-card'} ${player.connected ? 'is-connected' : 'is-offline'}`}
          key={player.id}
        >
          <PlayerToken id={player.id} name={player.name} />
          <strong>{player.name}</strong>
          <span>
            {player.status === 'alive'
              ? 'Alive'
              : player.status === 'killed'
                ? 'Killed'
                : 'Banished'}
          </span>
          <small>{player.connected ? 'Connected' : 'Disconnected'}</small>
        </div>
      ))}
    </div>
  )
}

interface GameAlertProps {
  error: string
  retry: () => Promise<unknown> | void
}

function GameAlert({ error, retry }: GameAlertProps) {
  if (!error) return null
  const expired = /expired/i.test(error)
  return (
    <div className="game-alert" role="alert">
      <p>{error}</p>
      {!expired && (
        <button className="game-alert-retry" type="button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  )
}

function MissionSupplies() {
  const dialogRef = useRef<HTMLDialogElement>(null)

  return (
    <>
      <button
        className="tv-supplies-open"
        type="button"
        onClick={() => dialogRef.current?.showModal()}
      >
        Mission supplies
      </button>
      {createPortal(
        <dialog
          ref={dialogRef}
          className="tv-supplies"
          aria-labelledby="tv-supplies-title"
        >
          <div className="tv-supplies-head">
            <h2 id="tv-supplies-title">Mission supplies</h2>
            <button
              className="tv-supplies-close"
              type="button"
              onClick={() => dialogRef.current?.close()}
            >
              Close
            </button>
          </div>
          <div className="tv-supplies-list">
            {MISSION_CYCLE.map((mission) => (
              <section key={mission.id}>
                <h3>{mission.title}</h3>
                <ul>
                  {mission.materials.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            ))}
            <section>
              <h3>The House Ledger key</h3>
              <p>Write one letter on each numbered card before play.</p>
              <ul className="tv-ledger-key">
                {Object.entries(LEDGER_LETTERS).map(([number, letter]) => (
                  <li key={number}>
                    <strong>{number}</strong> {letter}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  )
}

interface TVViewProps {
  game: GameState
  session: Session
  connection: Connection
  connectionError: string
  retry: () => Promise<unknown> | void
  command: TvCommand
  startGame: (count: number) => Promise<unknown> | void
  audio: TvAudio
  leave: () => void
}

export function TVView({
  game,
  session,
  connection,
  connectionError,
  retry,
  command,
  startGame,
  audio,
  leave,
}: TVViewProps) {
  const timer = useCountdown(game)
  const message = phaseMessage(game)
  const maxTraitors = Math.max(1, Math.floor((game.players.length - 1) / 2))
  const defaultTraitorCount = String(
    Math.max(1, Math.min(game.traitorCount || 2, maxTraitors)),
  )
  const [traitorInput, setTraitorInput] = useState('')
  const traitorCount = traitorInput === '' ? defaultTraitorCount : traitorInput
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const canControl = connection === 'connected' && !busy
  const showMission = ['mission', 'mission_complete'].includes(game.phase)
  const missionPageKey = `${session.code}:${game.missionNumber ?? ''}:${game.phase}`
  const [missionPageState, setMissionPageState] = useState<{
    key: string
    index: number
  }>({
    key: missionPageKey,
    index: game.phase === 'mission_complete' ? MISSION_PAGE_COUNT - 1 : 0,
  })
  let missionPage = missionPageState.index
  if (missionPageState.key !== missionPageKey) {
    missionPage =
      game.phase === 'mission_complete' ? MISSION_PAGE_COUNT - 1 : 0
    setMissionPageState({ key: missionPageKey, index: missionPage })
  }
  function setMissionPage(index: number) {
    setMissionPageState({ key: missionPageKey, index })
  }
  const manualActions: Array<{ action: string; label: string }> = []
  if (game.autoFlow) {
    const skipLabels: Partial<Record<GamePhase, string>> = {
      mission: 'Skip mission',
      mission_complete: 'Start round table',
      discussion: 'End the round table',
      defense: 'Skip the defense timer',
      blindfold: 'Skip the blindfold countdown',
      revealed: 'Let the night begin',
      morning: 'Continue',
    }
    const skipLabel = skipLabels[game.phase]
    if (skipLabel) manualActions.push({ action: 'skip', label: skipLabel })
    if (game.phase === 'banishment')
      manualActions.push({ action: 'reveal', label: 'Reveal the role now' })
  } else {
    if (['ready', 'morning'].includes(game.phase))
      manualActions.push({ action: 'start_mission', label: 'Start next mission' })
    if (game.phase === 'mission')
      manualActions.push({ action: 'skip_mission', label: 'Skip mission' })
    if (game.phase === 'mission_complete')
      manualActions.push({
        action: 'start_discussion',
        label: 'Start round table',
      })
    if (game.phase === 'revealed')
      manualActions.push({ action: 'start_night', label: 'Let the night begin' })
    if (['discussion', 'defense', 'blindfold'].includes(game.phase))
      manualActions.push({ action: 'skip', label: 'Skip the wait' })
    if (game.phase === 'banishment')
      manualActions.push({ action: 'reveal', label: 'Reveal the role now' })
  }

  async function run(action: string) {
    setError('')
    setBusy(true)
    try {
      await command(action)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function start() {
    setError('')
    const count = Number(traitorCount)
    if (game.players.length < 3) {
      setError('At least three players must join before the game can start.')
      return
    }
    if (!Number.isInteger(count) || count < 1 || count > maxTraitors) {
      setError(
        'Choose at least one traitor and keep the faithful in the majority.',
      )
      return
    }
    setBusy(true)
    try {
      await startGame(count)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="tv-view">
      <section className="tv-prompt">
        <div className="tv-top">
          <div className="tv-meta">
            Room code: <strong>{session.code}</strong> ·{' '}
            {connection === 'connected' ? 'Connected' : 'Reconnecting...'}
          </div>
          {showMission && timer && (
            <div
              className="game-timer tv-top-timer"
              role="timer"
              aria-label={`Time remaining ${timer}`}
            >
              {timer}
            </div>
          )}
          <div className="tv-top-actions">
            {showMission && (
              <TVMissionPageNav
                pageIndex={missionPage}
                onChange={setMissionPage}
              />
            )}
            <TVAudioControls audio={audio} />
            <button className="leave-button" type="button" onClick={leave}>
              Leave
            </button>
          </div>
        </div>
        <GameAlert error={connectionError} retry={retry} />
        {error && (
          <p className="game-error tv-action-error" role="alert">
            {error}
          </p>
        )}
        {showMission ? (
          <TVMissionStage
            phase={game.phase}
            missionNumber={game.missionNumber}
            seed={session.code}
            pageIndex={missionPage}
          />
        ) : (
          <div className="tv-message">
            <h1>{message.title}</h1>
            <p>{message.detail}</p>
            {timer && (
              <div
                className="game-timer"
                aria-label={`Time remaining ${timer}`}
              >
                {timer}
              </div>
            )}
            {game.phase === 'lobby' && (
              <>
                <div className="tv-setup">
                  <h2>Set up the game</h2>
                  <p>
                    Choose the number of traitors, then start the game. Players
                    join with the room code.
                  </p>
                  <label htmlFor="traitor-count">Number of traitors</label>
                  <input
                    id="traitor-count"
                    type="number"
                    min="1"
                    max={maxTraitors}
                    value={traitorCount}
                    onChange={(event) => setTraitorInput(event.target.value)}
                  />
                  <button
                    className="tv-start"
                    type="button"
                    disabled={!canControl || game.players.length < 3}
                    onClick={start}
                  >
                    {busy ? 'Starting...' : 'Start game'}
                  </button>
                  <p className="tv-setup-note">
                    {game.players.length < 3
                      ? 'At least three players must join before the game can start.'
                      : `${game.players.length} players joined.`}
                  </p>
                </div>
                <MissionSupplies />
              </>
            )}
          </div>
        )}
        {manualActions.length > 0 && (
          <details className="tv-manual">
            <summary>Manual controls</summary>
            <p>Use these if the automatic loop waits.</p>
            <div className="tv-controls">
              {manualActions.map((item) => (
                <button
                  key={item.action}
                  className="tv-control"
                  type="button"
                  disabled={!canControl}
                  onClick={() => run(item.action)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </details>
        )}
      </section>
      <aside className="tv-players">
        <h2 className="tv-players-title">Players</h2>
        <PlayerList players={game.players} />
      </aside>
    </main>
  )
}

type PlayerAction = (value?: string) => Promise<unknown> | void

// Long ballots get a small explicit page so every target stays on screen.
const TARGET_PAGE_SIZE = 8

interface PlayerViewProps {
  game: GameState
  connection: Connection
  connectionError: string
  retry: () => Promise<unknown> | void
  vote: PlayerAction
  chooseNight: PlayerAction
  lockNight: PlayerAction
  reveal: PlayerAction
  skipTimer: PlayerAction
  canSkipTimer: boolean
  leave: () => void
}

export function PlayerView({
  game,
  connection,
  connectionError,
  retry,
  vote,
  chooseNight,
  lockNight,
  reveal,
  skipTimer,
  canSkipTimer,
  leave,
}: PlayerViewProps) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revealedPhase, setRevealedPhase] = useState<string | null>(null)
  const [targetPage, setTargetPage] = useState(0)
  const [pagePhase, setPagePhase] = useState(game.phase)
  const phaseKey = `${game.phase}:${game.version ?? ''}`
  const roleVisible = revealedPhase === phaseKey
  // Reset the ballot page during render whenever the phase changes.
  if (pagePhase !== game.phase) {
    setPagePhase(game.phase)
    setTargetPage(0)
  }
  useEffect(() => {
    function hideRole() {
      if (document.hidden) setRevealedPhase(null)
    }
    document.addEventListener('visibilitychange', hideRole)
    return () => document.removeEventListener('visibilitychange', hideRole)
  }, [])
  const timer = useCountdown(game)
  const self = game.self
  const statusLabel =
    self.status === 'alive'
      ? 'Alive'
      : self.status === 'killed'
        ? 'Killed'
        : 'Banished'
  const isTraitorNight =
    game.phase === 'night' && self.role === 'traitor' && self.status === 'alive'
  const ballot =
    ['vote', 'revote'].includes(game.phase) &&
    self.status === 'alive' &&
    !game.voted
  const candidates = new Set(game.candidates.map((player) => player.id))
  const targets = game.players.filter(
    (player) =>
      player.status === 'alive' &&
      player.id !== self.id &&
      (game.phase !== 'revote' || candidates.has(player.id)) &&
      (!isTraitorNight || !game.fellowTraitors.includes(player.name)),
  )
  const shouldPageTargets = targets.length > TARGET_PAGE_SIZE
  const targetPageCount = Math.max(
    1,
    Math.ceil(targets.length / TARGET_PAGE_SIZE),
  )
  const currentTargetPage = Math.min(targetPage, targetPageCount - 1)
  const firstTargetIndex = currentTargetPage * TARGET_PAGE_SIZE
  const visibleTargets = shouldPageTargets
    ? targets.slice(firstTargetIndex, firstTargetIndex + TARGET_PAGE_SIZE)
    : targets
  const choices = game.nightChoices || []
  const ownChoice = choices.find((choice) => choice.name === self.name)
  const anyLocked = choices.some((choice) => choice.locked)
  const allAgree =
    choices.length === game.eligible &&
    new Set(choices.map((choice) => choice.targetId)).size === 1
  const traitorNames = [self.name, ...game.fellowTraitors].filter((name) =>
    game.players.some(
      (player) => player.name === name && player.status === 'alive',
    ),
  )
  async function act(action: PlayerAction, value?: string) {
    setError('')
    setBusy(true)
    try {
      await action(value)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }
  let instruction = 'Look at the TV for the next cue.'
  if (game.isSelected)
    instruction = 'You have been chosen for banishment. Please stand.'
  else if (self.status !== 'alive')
    instruction =
      self.status === 'killed'
        ? 'You have been killed.'
        : 'You have been banished.'
  else if (game.phase === 'mission')
    instruction = 'Look at the TV for mission instructions.'
  else if (game.phase === 'mission_complete')
    instruction =
      'The mission is complete. The TV will show when the round table begins.'
  else if (game.phase === 'discussion')
    instruction = 'Discuss who should be banished. Watch the TV for the timer.'
  else if (game.phase === 'defense')
    instruction =
      'Listen to the tied players defend themselves. Watch the TV for the timer.'
  else if (game.voted)
    instruction = 'Your vote is locked. Wait for the other players.'
  else if (ballot)
    instruction =
      game.phase === 'revote'
        ? 'Vote for one of the tied players.'
        : 'Cast your vote. Your choice is final.'
  else if (isTraitorNight)
    instruction =
      'Once everyone is blindfolded, traitors may uncover their eyes. Choose the same victim, then lock in.'
  else if (game.phase === 'night')
    instruction = 'Put on your blindfold. Keep it on until morning.'
  else if (game.phase === 'blindfold')
    instruction =
      'Traitors, put your blindfolds back on. Everyone else, keep yours on.'
  else if (game.phase === 'banishment')
    instruction = 'Look at the TV and wait for the role reveal.'
  return (
    <main className="player-screen pv-screen">
      <header className="pv-top">
        <span
          className={`pv-connection pv-connection-${connection === 'connected' ? 'online' : 'offline'}`}
        >
          <span className="pv-connection-dot" aria-hidden="true" />
          {connection === 'connected' ? 'Connected' : 'Reconnecting...'}
        </span>
        <button className="pv-leave" type="button" onClick={leave}>
          <LogOut aria-hidden="true" size={16} strokeWidth={2} />
          Leave
        </button>
      </header>
      <GameAlert error={connectionError} retry={retry} />
      <section className="pv-card pv-identity">
        <div className="pv-identity-text">
          <h1>{self.name}</h1>
          <span className={`pv-status pv-status-${self.status}`}>
            <span className="pv-visually-hidden">Status: </span>
            {statusLabel}
          </span>
        </div>
        {self.role && (
          <button
            className="pv-role-toggle"
            type="button"
            onClick={() => setRevealedPhase(roleVisible ? null : phaseKey)}
            aria-expanded={roleVisible}
          >
            {roleVisible ? (
              <EyeOff aria-hidden="true" size={18} strokeWidth={2} />
            ) : (
              <Eye aria-hidden="true" size={18} strokeWidth={2} />
            )}
            {roleVisible ? 'Hide my role' : 'Show my role'}
          </button>
        )}
      </section>
      {self.role && roleVisible && (
        <section className={`pv-card pv-role-reveal pv-role-${self.role}`}>
          <span className="pv-seal" aria-hidden="true">
            {self.role === 'traitor' ? 'T' : 'F'}
          </span>
          <div className="pv-role-copy">
            <p className="pv-role-line">
              Your role: {self.role === 'traitor' ? 'Traitor' : 'Faithful'}
            </p>
            {self.role === 'traitor' && game.fellowTraitors.length > 0 && (
              <p className="pv-role-help">
                Other traitors: {game.fellowTraitors.join(', ')}
              </p>
            )}
          </div>
        </section>
      )}
      <section className="pv-instruction" role="status" aria-live="polite">
        <p>{instruction}</p>
      </section>
      {game.isSelected && (
        <section className="pv-private">
          <strong>Private prompt. Do not read this aloud.</strong>
          <p>Take a moment. When you are ready, reveal your true allegiance.</p>
          <button
            className="pv-reveal"
            type="button"
            disabled={busy || connection !== 'connected'}
            onClick={() => act(reveal)}
          >
            <ShieldCheck aria-hidden="true" size={18} strokeWidth={2} />
            Reveal my role
          </button>
        </section>
      )}
      {isTraitorNight && (
        <section className="pv-card pv-night">
          <h2>Traitor choices</h2>
          <div className="pv-choice-list">
            {traitorNames.map((name) => {
              const choice = choices.find((item) => item.name === name)
              return (
                <p key={name} className="pv-choice">
                  {name}:{' '}
                  {choice
                    ? `${choice.targetName}${choice.locked ? ' (locked)' : ''}`
                    : 'Choosing...'}
                </p>
              )
            })}
          </div>
          {ownChoice && (
            <button
              className="pv-lock"
              type="button"
              disabled={
                busy ||
                connection !== 'connected' ||
                game.nightLocked ||
                !allAgree
              }
              onClick={() => act(lockNight)}
            >
              {game.nightLocked ? 'Choice locked' : 'Lock in'}
            </button>
          )}
          {ownChoice && !allAgree && (
            <p className="pv-helper">
              All traitors must choose the same victim before locking in.
            </p>
          )}
        </section>
      )}
      {error && (
        <p className="game-error pv-error" role="alert">
          {error}
        </p>
      )}
      {(ballot || (isTraitorNight && !game.nightLocked)) && (
        <section
          className="pv-ballot"
          aria-label={isTraitorNight ? 'Choose a victim' : 'Cast your vote'}
        >
          <div className="pv-targets">
            {visibleTargets.map((player) => (
              <button
                key={player.id}
                className="pv-target"
                type="button"
                style={
                  { '--player-color': playerColor(player.id) } as CSSProperties
                }
                aria-pressed={
                  isTraitorNight
                    ? ownChoice?.targetId === player.id
                    : undefined
                }
                disabled={
                  busy ||
                  connection !== 'connected' ||
                  (isTraitorNight && anyLocked)
                }
                onClick={() =>
                  act(isTraitorNight ? chooseNight : vote, player.id)
                }
              >
                <PlayerToken
                  id={player.id}
                  name={player.name}
                  className="pv-target-initial"
                />
                <span className="pv-target-name">{player.name}</span>
              </button>
            ))}
          </div>
          {shouldPageTargets && (
            <div className="pv-targets-pager">
              <button
                className="pv-page"
                type="button"
                aria-disabled={currentTargetPage === 0}
                onClick={() => {
                  if (currentTargetPage > 0)
                    setTargetPage(currentTargetPage - 1)
                }}
              >
                Previous
              </button>
              <span className="pv-page-range" aria-live="polite">
                {`${firstTargetIndex + 1}-${Math.min(
                  firstTargetIndex + TARGET_PAGE_SIZE,
                  targets.length,
                )} of ${targets.length}`}
              </span>
              <button
                className="pv-page"
                type="button"
                aria-disabled={currentTargetPage >= targetPageCount - 1}
                onClick={() => {
                  if (currentTargetPage < targetPageCount - 1)
                    setTargetPage(currentTargetPage + 1)
                }}
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}
      {(timer || canSkipTimer) && (
        <footer className="pv-footer">
          <div className="pv-skip-row">
            {timer && (
              <span
                className="pv-timer"
                role="timer"
                aria-label={`Time remaining ${timer}`}
              >
                {timer}
              </span>
            )}
            {canSkipTimer && (
              <button
                className="pv-skip"
                type="button"
                disabled={busy || connection !== 'connected'}
                onClick={() => act(skipTimer)}
                aria-describedby="pv-skip-note"
              >
                <SkipForward aria-hidden="true" size={16} strokeWidth={2} />
                Skip timer
              </button>
            )}
          </div>
          {canSkipTimer && (
            <p id="pv-skip-note" className="pv-skip-note">
              Ends this timer for everyone.
            </p>
          )}
        </footer>
      )}
    </main>
  )
}
