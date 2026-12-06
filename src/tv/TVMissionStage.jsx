import { useEffect, useState } from 'react'
import {
  LEDGER_LETTERS,
  PATTERN_COLORS,
  missionForNumber,
  missionMaterial,
  normalizeMissionNumber,
} from './missions.js'
import './tv-missions.css'

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.ceil(totalSeconds))
  const minutes = String(Math.floor(safe / 60)).padStart(2, '0')
  const seconds = String(safe % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

function describePattern(squares) {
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

function PatternBoard({ squares }) {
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

function useActivityClock(activity) {
  const first = activity[0] ?? null
  const [status, setStatus] = useState('idle')
  const [stepIndex, setStepIndex] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(first?.seconds ?? 0)
  const [deadline, setDeadline] = useState(null)

  useEffect(() => {
    if (status !== 'running' || deadline === null) return undefined
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setSecondsLeft(left)
      if (left === 0) {
        const nextIndex = stepIndex + 1
        if (nextIndex < activity.length) {
          setStepIndex(nextIndex)
          setSecondsLeft(activity[nextIndex].seconds)
          setDeadline(Date.now() + activity[nextIndex].seconds * 1000)
        } else {
          setStatus('done')
          setDeadline(null)
        }
      }
    }, 200)
    return () => clearInterval(timer)
  }, [status, deadline, stepIndex, activity])

  function start() {
    if (!first) return
    setStatus('running')
    setStepIndex(0)
    setSecondsLeft(first.seconds)
    setDeadline(Date.now() + first.seconds * 1000)
  }

  function reset() {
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

function ActivityClock({ clock }) {
  if (clock.activity.length === 0) return null
  const idle = clock.status === 'idle'
  const first = clock.activity[0]
  const next = clock.activity[1]
  const label =
    clock.status === 'done'
      ? 'Time'
      : (clock.step?.label ?? first.label)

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
          ? `${first.label} ${first.seconds}s, then ${next.label.toLowerCase()} ${next.seconds}s. The room timer is separate.`
          : 'Activity clock. The room timer is separate.'}
      </p>
      {idle ? null : (
        <button type="button" className="tv-mission-link" onClick={clock.reset}>
          Reset
        </button>
      )}
    </div>
  )
}

function PatternMaterial({ squares, complete, clock }) {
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
            Start the study when every team is at its table. The 90-second build
            starts when the study ends.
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

function LedgerMaterial({ numbers, complete }) {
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
                complete ? `Letter ${LEDGER_LETTERS[number]}` : 'Letter hidden'
              }
            >
              {complete ? LEDGER_LETTERS[number] : '?'}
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

function WordMaterial({ letters, complete, clock }) {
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
        <p className="tv-material-hint">
          The group agrees which words count.
        </p>
      ) : (
        <ActivityClock clock={clock} />
      )}
    </div>
  )
}

function TossMaterial({ numbers }) {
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

function MissionMaterial({ material, complete, clock }) {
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

export function TVMissionPrepChecklist({ missionNumber, live = false }) {
  const number = normalizeMissionNumber(missionNumber)
  const mission = missionForNumber(number)
  return (
    <section className="tv-mission-card tv-mission-prep">
      <h2>Setup</h2>
      <p className="tv-mission-lead">{mission.prepLead}</p>
      <h3>You need</h3>
      <ul className="tv-mission-needs">
        {mission.materials.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {live ? null : (
        <details className="tv-mission-foldout">
          <summary>Open the prep checklist</summary>
          {mission.prepKey ? (
            <>
              <h4>Letter key</h4>
              <p className="tv-mission-key">{mission.prepKey}</p>
            </>
          ) : null}
          <ol>
            {mission.prep.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
          <p>Set these out before the mission. Any guest can do it.</p>
        </details>
      )}
    </section>
  )
}

function MissionExperience({ phase, number, seed }) {
  const mission = missionForNumber(number)
  const complete = phase === 'mission_complete'
  const material = missionMaterial(mission, number, seed)
  const clock = useActivityClock(mission.activity)
  const cyclePosition = ((number - 1) % 4) + 1

  return (
    <section
      className={`tv-mission-stage${complete ? ' is-complete' : ''}`}
      aria-labelledby="tv-mission-title"
    >
      <header className="tv-mission-head">
        <p className="tv-mission-kicker">
          {complete ? 'Mission complete' : 'Mission live'} · Mission {number} ·
          cycle position {cyclePosition} of 4
        </p>
        <h1 id="tv-mission-title">{mission.title}</h1>
        <p className="tv-mission-pitch">{mission.pitch}</p>
        <p className="tv-mission-players">{mission.players}</p>
      </header>

      <div className="tv-mission-layout">
        <div className="tv-mission-main">
          <section
            className="tv-mission-material"
            aria-label="Challenge material"
          >
            <div className="tv-mission-material-head">
              <h2>{complete ? 'Check the result' : 'Challenge material'}</h2>
            </div>
            <MissionMaterial
              material={material}
              complete={complete}
              clock={clock}
            />
          </section>

          {complete ? (
            <section className="tv-mission-card tv-mission-score">
              <h2>Score window</h2>
              <p className="tv-score-window">
                30 seconds. Agree the score and write it down.
              </p>
              <p>{mission.scoring}</p>
              <p className="tv-mission-honest">
                The room timer keeps going through this window. A skip on any
                phone or the TV affects everyone.
              </p>
            </section>
          ) : (
            <section className="tv-mission-card tv-mission-play">
              <h2>How to play</h2>
              <ol>
                {mission.play.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          )}
        </div>

        {complete ? null : (
          <aside className="tv-mission-side">
            <TVMissionPrepChecklist missionNumber={number} live />

            <section className="tv-mission-card">
              <h2>Scoring</h2>
              <p>{mission.scoring}</p>
              <p className="tv-mission-honest">
                The group agrees the score and writes it down.
              </p>
            </section>

            <section className="tv-mission-card">
              <h2>Timing</h2>
              <p>{mission.roomTimer}</p>
              <p className="tv-mission-honest">
                The room timer keeps running. A skip on any phone or the TV
                affects everyone.
              </p>
            </section>
          </aside>
        )}
      </div>

      {complete ? null : (
        <footer className="tv-mission-foot">
          <p>{mission.note}</p>
        </footer>
      )}
    </section>
  )
}

export function TVMissionStage({ phase, missionNumber, seed = '' }) {
  if (phase !== 'mission' && phase !== 'mission_complete') return null
  const number = normalizeMissionNumber(missionNumber)
  return (
    <MissionExperience
      key={`${phase}:${number}:${seed}`}
      phase={phase}
      number={number}
      seed={seed}
    />
  )
}
