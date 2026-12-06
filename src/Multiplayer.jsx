import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Monitor, Users, Crown } from 'lucide-react'
import { HostView, PlayerView, TVView } from './GameViews.jsx'
import { supabase } from './lib/supabase.js'
import './multiplayer.css'

async function rpc(name, args = {}, signal = null) {
  if (!supabase) throw new Error('The game server is not configured.')
  let query = supabase.rpc(name, args)
  if (signal) query = query.abortSignal(signal)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data
}

function Entry({ onJoin }) {
  const [kind, setKind] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const mounted = useRef(true)
  const requestSequence = useRef(0)
  const requestController = useRef(null)

  const abortRequest = useCallback(() => {
    requestSequence.current++
    requestController.current?.abort()
    requestController.current = null
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      abortRequest()
    }
  }, [abortRequest])

  function cancelRequest() {
    abortRequest()
    setBusy(false)
  }

  async function enter(action) {
    cancelRequest()
    const request = ++requestSequence.current
    const controller = new AbortController()
    requestController.current = controller
    setBusy(true)
    setError('')
    let timeout
    try {
      const result = await Promise.race([
        action === 'create'
          ? rpc('game_create', {}, controller.signal)
          : rpc(
              'game_join',
              {
                code_input: code,
                kind_input: kind,
                name_input: kind === 'player' ? name : null,
                token_input: null,
              },
              controller.signal,
            ),
        new Promise((_, reject) => {
          timeout = setTimeout(() => {
            controller.abort()
            reject(
              new Error(
                'Connection timed out. Check the connection and try again.',
              ),
            )
          }, 5000)
        }),
      ])
      if (request === requestSequence.current && mounted.current)
        onJoin({ kind, ...result })
    } catch (err) {
      if (request === requestSequence.current && mounted.current)
        setError(err.message)
    } finally {
      clearTimeout(timeout)
      if (request === requestSequence.current) {
        requestController.current = null
        setBusy(false)
      }
    }
  }

  async function submit(event) {
    event.preventDefault()
    await enter('join')
  }

  if (!kind)
    return (
      <main className="entry-screen">
        <h1>I am...</h1>
        <div className="role-grid">
          <button
            className="role-card role-host"
            onClick={() => setKind('host')}
          >
            <Crown />
            <span>Host</span>
          </button>
          <button className="role-card role-tv" onClick={() => setKind('tv')}>
            <Monitor />
            <span>TV</span>
          </button>
          <button
            className="role-card role-player"
            onClick={() => setKind('player')}
          >
            <Users />
            <span>Player</span>
          </button>
        </div>
      </main>
    )

  function back() {
    cancelRequest()
    setKind('')
    setError('')
  }

  if (kind === 'tv')
    return (
      <main className="entry-screen">
        <button className="round-back" onClick={back}>
          <ArrowLeft size={20} /> Back
        </button>
        <section className="tv-entry">
          <h1>Start or rejoin a game</h1>
          <p>
            Create a new game on the TV, or rejoin an existing game with its
            room code.
          </p>
          {error && (
            <p className="game-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="join-submit"
            type="button"
            disabled={busy}
            onClick={() => enter('create')}
          >
            {busy ? 'Connecting...' : 'Create game'}
          </button>
          <form className="join-form" onSubmit={submit}>
            <h2>Rejoin an existing game</h2>
            <label htmlFor="room-code">Room code</label>
            <input
              id="room-code"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={6}
              required
            />
            <button className="join-submit" disabled={busy}>
              {busy ? 'Connecting...' : 'Rejoin game'}
            </button>
          </form>
        </section>
      </main>
    )

  return (
    <main className="entry-screen">
      <button className="round-back" onClick={back}>
        <ArrowLeft size={20} /> Back
      </button>
      <form className="join-form" onSubmit={submit}>
        <h1>{kind === 'host' ? 'Join as host' : 'Join as a player'}</h1>
        <label htmlFor="room-code">Room code</label>
        <input
          id="room-code"
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={6}
          required
        />
        {kind === 'player' && (
          <>
            <label htmlFor="join-name">Your name</label>
            <input
              id="join-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={24}
              autoComplete="name"
              required
            />
          </>
        )}
        {error && (
          <p className="game-error" role="alert">
            {error}
          </p>
        )}
        <button className="join-submit" disabled={busy}>
          {busy ? 'Connecting...' : 'Join game'}
        </button>
      </form>
    </main>
  )
}

export default function Multiplayer() {
  const [session, setSession] = useState(null)
  const [game, setGame] = useState(null)
  const [connection, setConnection] = useState('connecting')
  const [error, setError] = useState('')
  const sessionRef = useRef(null)
  const requestSequence = useRef(0)
  const refreshInFlight = useRef(false)
  const refreshController = useRef(null)

  const refresh = useCallback(async () => {
    if (
      !session ||
      refreshInFlight.current ||
      sessionRef.current !== session
    )
      return
    refreshInFlight.current = true
    const request = ++requestSequence.current
    const controller = new AbortController()
    refreshController.current = controller
    let timeout
    try {
      const result = await Promise.race([
        rpc(
          'game2_state',
          {
            code_input: session.code,
            kind_input: session.kind,
            name_input: session.name || null,
            token_input: session.token || null,
          },
          controller.signal,
        ),
        new Promise((_, reject) => {
          timeout = setTimeout(() => {
            controller.abort()
            reject(new Error('Connection timed out'))
          }, 5000)
        }),
      ])
      if (
        request === requestSequence.current &&
        sessionRef.current === session
      ) {
        setGame({ ...result, receivedAt: Date.now() })
        setConnection('connected')
        setError('')
      }
    } catch (err) {
      if (
        request === requestSequence.current &&
        sessionRef.current === session
      ) {
        setConnection('disconnected')
        setError(err.message)
      }
    } finally {
      clearTimeout(timeout)
      if (refreshController.current === controller)
        refreshController.current = null
      if (request === requestSequence.current) refreshInFlight.current = false
    }
  }, [session])

  useEffect(() => {
    if (!session) return
    let active = true
    async function update() {
      if (active) await refresh()
    }
    update()
    const timer = setInterval(update, 2000)
    window.addEventListener('online', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('online', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [session, refresh])

  function resetRequests() {
    requestSequence.current++
    refreshController.current?.abort()
    refreshController.current = null
    refreshInFlight.current = false
  }
  function join(next) {
    resetRequests()
    sessionRef.current = next
    setGame(null)
    setConnection('connecting')
    setError('')
    setSession(next)
  }
  function leave() {
    resetRequests()
    sessionRef.current = null
    setSession(null)
    setGame(null)
    setConnection('connecting')
    setError('')
  }
  async function command(action, value = null) {
    await rpc('game2_command', {
      code_input: session.code,
      token_input: session.token,
      command_input: action,
      value_input: value,
    })
    await refresh()
  }
  async function vote(target) {
    await rpc('game2_vote', {
      code_input: session.code,
      name_input: session.name,
      target_input: target,
    })
    await refresh()
  }
  if (!session) return <Entry onJoin={join} />
  if (!game)
    return (
      <main className="entry-screen">
        <h1>Connecting...</h1>
        {error && (
          <p className="game-error" role="alert">
            {error}
          </p>
        )}
        <button className="round-back" onClick={leave}>
          Leave
        </button>
      </main>
    )
  async function chooseNight(target) {
    await rpc('game2_night_choice', {
      code_input: session.code,
      name_input: session.name,
      target_input: target,
    })
    await refresh()
  }
  async function lockNight() {
    await rpc('game2_night_lock', {
      code_input: session.code,
      name_input: session.name,
    })
    await refresh()
  }
  async function reveal() {
    await rpc('game2_reveal', {
      code_input: session.code,
      name_input: session.name,
    })
    await refresh()
  }
  if (session.kind === 'player')
    return (
      <PlayerView
        game={game}
        connection={connection}
        connectionError={error}
        retry={refresh}
        vote={vote}
        chooseNight={chooseNight}
        lockNight={lockNight}
        reveal={reveal}
        leave={leave}
      />
    )
  if (session.kind === 'tv')
    return (
      <TVView
        game={game}
        session={session}
        connection={connection}
        connectionError={error}
        retry={refresh}
        leave={leave}
      />
    )
  return (
    <HostView
      game={game}
      connection={connection}
      connectionError={error}
      retry={refresh}
      command={command}
      leave={leave}
    />
  )
}
