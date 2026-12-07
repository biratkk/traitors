import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  LEDGER_LETTERS,
  MISSION_PAGES,
  MISSION_PAGE_COUNT,
  PATTERN_COLORS,
  missionForNumber,
  missionMaterial,
  normalizeMissionNumber,
} from './missions.js'
import { playTvMissionCue } from './tvMissionAudioEngine.js'
import './tv-missions.css'
import type { GamePhase } from '../gameTypes.ts'

interface ActivityStep {
  kind: string
  label: string
  seconds: number
}

interface Mission {
  id: string
  number: number
  title: string
  setup: string[]
  roomTimer: string
  activity: ActivityStep[]
  materials: string[]
  play: string[]
  scoring: string
}

interface PatternMaterialData {
  kind: 'pattern'
  squares: number[]
}

interface SlotsMaterialData {
  kind: 'slots'
  numbers: number[]
}

interface LettersMaterialData {
  kind: 'letters'
  letters: string[]
}

interface OrderMaterialData {
  kind: 'order'
  numbers: number[]
}

type MissionMaterialData =
  | PatternMaterialData
  | SlotsMaterialData
  | LettersMaterialData
  | OrderMaterialData

interface MissionPageInfo {
  id: string
  title: string
}

interface ActivityClockState {
  activity: ActivityStep[]
  status: 'idle' | 'running' | 'done'
  step: ActivityStep | null
  secondsLeft: number
  start: () => void
  reset: () => void
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds))
  const minutes = String(Math.floor(safe / 60)).padStart(2, '0')
  const seconds = String(safe % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

function describePattern(squares: number[]): string {
  return [0, 1, 2, 3]
    .map((row) => {
      const colors = squares
        .slice(row * 4, row * 4 + 4)
        .map((index) => PATTERN_COLORS[index].name)
        .join(', ')
      return `Row ${row + 1}: ${colors}.`
    })
    .join(' ')
}

function PatternBoard({ squares }: { squares: number[] }) {
  return (
    <div
      className="tv-pattern-board"
      role="img"
      aria-label={`Four by four colour pattern. ${describePattern(squares)}`}
    >
      {squares.map((colorIndex, index) => (
        <span
          className="tv-pattern-cell"
          key={index}
          style={{ backgroundColor: PATTERN_COLORS[colorIndex].hex }}
        />
      ))}
    </div>
  )
}

function useActivityClock(activity: ActivityStep[]): ActivityClockState {
  const first = activity[0] ?? null
  const [status, setStatus] = useState<'idle' | 'running' | 'done'>('idle')
  const [stepIndex, setStepIndex] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(first?.seconds ?? 0)
  const [deadline, setDeadline] = useState<number | null>(null)
  const warnedStep = useRef<number | null>(null)

  useEffect(() => {
    if (status !== 'running' || deadline === null) return undefined
    let finished = false
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setSecondsLeft(left)
      if (left === 10 && warnedStep.current !== stepIndex) {
        warnedStep.current = stepIndex
        playTvMissionCue('warning')
      }
      if (left === 0 && !finished) {
        finished = true
        const nextIndex = stepIndex + 1
        if (nextIndex < activity.length) {
          setStepIndex(nextIndex)
          setSecondsLeft(activity[nextIndex].seconds)
          setDeadline(Date.now() + activity[nextIndex].seconds * 1000)
          playTvMissionCue('build')
        } else {
          setStatus('done')
          setDeadline(null)
          playTvMissionCue('time')
        }
      }
    }, 200)
    return () => clearInterval(timer)
  }, [status, deadline, stepIndex, activity])

  function start() {
    if (!first) return
    warnedStep.current = null
    setStatus('running')
    setStepIndex(0)
    setSecondsLeft(first.seconds)
    setDeadline(Date.now() + first.seconds * 1000)
    playTvMissionCue('study')
  }

  function reset() {
    warnedStep.current = null
    setStatus('idle')
    setStepIndex(0)
    setSecondsLeft(first?.seconds ?? 0)
    setDeadline(null)
  }

  return {
    activity,
    status,
    step: activity[stepIndex] ?? null,
    secondsLeft,
    start,
    reset,
  }
}

function ActivityClock({ clock }: { clock: ActivityClockState }) {
  if (clock.activity.length === 0) return null
  const idle = clock.status === 'idle'
  const first = clock.activity[0]
  const next = clock.activity[1]
  const label =
    clock.status === 'done' ? 'Time' : (clock.step?.label ?? first.label)

  return (
    <div className="tv-activity-clock">
      {idle ? (
        <button
          type="button"
          className="tv-mission-primary"
          onClick={clock.start}
        >
          Start {first.label.toLowerCase()} · {formatClock(first.seconds)}
        </button>
      ) : (
        <div
          className={`tv-clock-display${clock.status === 'done' ? ' is-done' : ''}`}
          role="timer"
          aria-label={`${label} time ${formatClock(clock.secondsLeft)}`}
        >
          <span>{label}</span>
          <strong>{formatClock(clock.secondsLeft)}</strong>
        </div>
      )}
      <p className="tv-material-hint">
        {idle && next
          ? `${first.label} ${formatClock(first.seconds)}, then ${next.label.toLowerCase()} ${formatClock(next.seconds)}. The room timer is separate.`
          : idle
            ? `${first.label} ${formatClock(first.seconds)}. The room timer is separate.`
            : 'The room timer is separate.'}
      </p>
      {idle ? null : (
        <button type="button" className="tv-mission-link" onClick={clock.reset}>
          Reset
        </button>
      )}
    </div>
  )
}

function PatternMaterial({
  squares,
  complete,
  clock,
}: {
  squares: number[]
  complete: boolean
  clock: ActivityClockState
}) {
  if (complete) {
    return (
      <div className="tv-material-stack">
        <PatternBoard squares={squares} />
        <p className="tv-material-hint">
          Check each square against the original. Colour and position must both
          match.
        </p>
      </div>
    )
  }

  if (clock.status === 'idle') {
    return (
      <div className="tv-material-stack">
        <div className="tv-material-panel">
          <strong>Pattern ready.</strong>
          <p>
            Start the study when every team is at its table. The build clock
            starts after the study.
          </p>
        </div>
        <ActivityClock clock={clock} />
      </div>
    )
  }

  const studying = clock.status === 'running' && clock.step?.kind === 'study'
  if (studying) {
    return (
      <div className="tv-material-stack">
        <PatternBoard squares={squares} />
        <ActivityClock clock={clock} />
      </div>
    )
  }

  return (
    <div className="tv-material-stack">
      <div className="tv-material-panel">
        <strong>
          {clock.status === 'done' ? 'Time.' : 'Pattern hidden. Build from memory.'}
        </strong>
        <p>
          {clock.status === 'done'
            ? 'Count matching squares across all three teams.'
            : 'Each team rebuilds its grid. The board stays hidden.'}
        </p>
      </div>
      <ActivityClock clock={clock} />
    </div>
  )
}

function LedgerMaterial({
  numbers,
  complete,
}: {
  numbers: number[]
  complete: boolean
}) {
  const ledgerLetters = LEDGER_LETTERS as Record<number, string>
  return (
    <div className="tv-material-stack">
      <div className="tv-ledger-grid">
        {numbers.map((number, index) => (
          <div className="tv-ledger-slot" key={`${number}-${index}`}>
            <span className="tv-ledger-position">Slot {index + 1}</span>
            <strong>{number}</strong>
            <span
              className={`tv-ledger-letter${complete ? '' : ' is-hidden'}`}
              aria-label={
                complete
                  ? `Letter ${ledgerLetters[number]}`
                  : 'Letter hidden'
              }
            >
              {complete ? ledgerLetters[number] : '?'}
            </span>
          </div>
        ))}
      </div>
      <p className="tv-material-hint">
        {complete
          ? 'Check the six letters against the writer’s paper.'
          : 'The six numbers are the order. Letters stay hidden until the check.'}
      </p>
    </div>
  )
}

function WordMaterial({
  letters,
  complete,
  clock,
}: {
  letters: string[]
  complete: boolean
  clock: ActivityClockState
}) {
  return (
    <div className="tv-material-stack">
      <div className="tv-word-grid">
        {letters.map((letter, index) => (
          <span className="tv-word-tile" key={`${letter}-${index}`}>
            {letter}
          </span>
        ))}
      </div>
      {complete ? (
        <p className="tv-material-hint">The group agrees which words count.</p>
      ) : (
        <ActivityClock clock={clock} />
      )}
    </div>
  )
}

function TossMaterial({ numbers }: { numbers: number[] }) {
  return (
    <div className="tv-material-stack">
      <ol
        className="tv-toss-order"
        aria-label={`Cup order: ${numbers.join(', ')}`}
      >
        {numbers.map((number, index) => (
          <li key={number}>
            <span>Throw {index + 1}</span>
            <strong>{number}</strong>
          </li>
        ))}
      </ol>
      <p className="tv-material-hint">
        Hit the cups in this order. A miss or a wrong cup does not advance the
        order.
      </p>
    </div>
  )
}

function MissionMaterial({
  material,
  complete,
  clock,
}: {
  material: MissionMaterialData
  complete: boolean
  clock: ActivityClockState
}) {
  if (material.kind === 'pattern') {
    return (
      <PatternMaterial
        squares={material.squares}
        complete={complete}
        clock={clock}
      />
    )
  }
  if (material.kind === 'slots') {
    return <LedgerMaterial numbers={material.numbers} complete={complete} />
  }
  if (material.kind === 'letters') {
    return (
      <WordMaterial
        letters={material.letters}
        complete={complete}
        clock={clock}
      />
    )
  }
  return <TossMaterial numbers={material.numbers} />
}

function MissionPage({
  page,
  className = '',
  children,
}: {
  page: MissionPageInfo
  className?: string
  children: ReactNode
}) {
  return (
    <section
      className={`tv-mission-page${className ? ` ${className}` : ''}`}
      aria-labelledby={`tv-mission-page-${page.id}`}
    >
      <header className="tv-mission-page-head">
        <h2 id={`tv-mission-page-${page.id}`}>{page.title}</h2>
      </header>
      <div className="tv-mission-page-body">{children}</div>
    </section>
  )
}

function SetupPage({ mission }: { mission: Mission }) {
  return (
    <MissionPage page={MISSION_PAGES[0]} className="tv-mission-setup">
      <ol className="tv-mission-steps">
        {mission.setup.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    </MissionPage>
  )
}

function PlayPage({ mission }: { mission: Mission }) {
  return (
    <MissionPage page={MISSION_PAGES[1]} className="tv-mission-play">
      <ol className="tv-mission-steps">
        {mission.play.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </MissionPage>
  )
}

function ScoringPage({ mission }: { mission: Mission }) {
  return (
    <MissionPage page={MISSION_PAGES[2]} className="tv-mission-scoring">
      <p>{mission.scoring}</p>
    </MissionPage>
  )
}

function TimingPage({ mission }: { mission: Mission }) {
  const activity = mission.activity
    .map((step) => `${step.label} ${formatClock(step.seconds)}`)
    .join(', then ')
  return (
    <MissionPage page={MISSION_PAGES[3]} className="tv-mission-timing">
      <p>{mission.roomTimer}</p>
      {activity ? (
        <p className="tv-mission-aside">Challenge clock: {activity}.</p>
      ) : null}
    </MissionPage>
  )
}

function ChallengePage({
  mission,
  material,
  complete,
  clock,
}: {
  mission: Mission
  material: MissionMaterialData
  complete: boolean
  clock: ActivityClockState
}) {
  return (
    <MissionPage page={MISSION_PAGES[4]} className="tv-mission-challenge">
      <MissionMaterial
        material={material}
        complete={complete}
        clock={clock}
      />
      {complete ? (
        <p className="tv-challenge-score">{mission.scoring}</p>
      ) : null}
    </MissionPage>
  )
}

function MissionExperience({
  phase,
  number,
  seed,
  pageIndex,
}: {
  phase: 'mission' | 'mission_complete'
  number: number
  seed: string
  pageIndex: number
}) {
  const mission = missionForNumber(number) as Mission
  const complete = phase === 'mission_complete'
  const material = missionMaterial(mission, number, seed) as MissionMaterialData
  const clock = useActivityClock(mission.activity)
  const safePage = Math.min(
    Math.max(0, Number.isInteger(pageIndex) ? pageIndex : 0),
    MISSION_PAGE_COUNT - 1,
  )
  const page = MISSION_PAGES[safePage]

  let content: ReactNode = null
  if (page.id === 'setup')
    content = <SetupPage mission={mission} />
  if (page.id === 'play') content = <PlayPage mission={mission} />
  if (page.id === 'scoring') content = <ScoringPage mission={mission} />
  if (page.id === 'timing') content = <TimingPage mission={mission} />
  if (page.id === 'challenge')
    content = (
      <ChallengePage
        mission={mission}
        material={material}
        complete={complete}
        clock={clock}
      />
    )

  return (
    <section
      className={`tv-mission-stage${complete ? ' is-complete' : ''}`}
      aria-labelledby="tv-mission-title"
    >
      <header className="tv-mission-head">
        <h1 id="tv-mission-title">
          Mission {number} · {mission.title}
        </h1>
        <p className="tv-mission-count">
          {page.title} · {safePage + 1} of {MISSION_PAGE_COUNT}
        </p>
        <p className="tv-visually-hidden" role="status">
          Page {safePage + 1} of {MISSION_PAGE_COUNT}: {page.title}
        </p>
      </header>
      <div className="tv-mission-pages">{content}</div>
    </section>
  )
}

export function TVMissionPageNav({
  pageIndex,
  onChange,
}: {
  pageIndex: number
  onChange: (index: number) => void
}) {
  const safePage = Math.min(
    Math.max(0, Number.isInteger(pageIndex) ? pageIndex : 0),
    MISSION_PAGE_COUNT - 1,
  )

  function changePage(index: number) {
    if (index === safePage) return
    onChange(index)
    playTvMissionCue('page')
  }

  return (
    <div className="tv-page-nav" role="group" aria-label="Mission pages">
      <button
        type="button"
        className="tv-page-button"
        aria-label="Previous mission page"
        disabled={safePage === 0}
        onClick={() => changePage(Math.max(0, safePage - 1))}
      >
        <ChevronLeft aria-hidden="true" size={24} strokeWidth={2} />
      </button>
      <button
        type="button"
        className="tv-page-button"
        aria-label="Next mission page"
        disabled={safePage >= MISSION_PAGE_COUNT - 1}
        onClick={() => changePage(Math.min(MISSION_PAGE_COUNT - 1, safePage + 1))}
      >
        <ChevronRight aria-hidden="true" size={24} strokeWidth={2} />
      </button>
    </div>
  )
}

export function TVMissionStage({
  phase,
  missionNumber,
  seed = '',
  pageIndex = 0,
}: {
  phase: GamePhase
  missionNumber?: number
  seed?: string
  pageIndex?: number
}) {
  if (phase !== 'mission' && phase !== 'mission_complete') return null
  const number = normalizeMissionNumber(missionNumber)
  return (
    <MissionExperience
      key={`${phase}:${number}:${seed}`}
      phase={phase}
      number={number}
      seed={seed}
      pageIndex={pageIndex}
    />
  )
}
