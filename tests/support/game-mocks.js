/*
 * Shared browser-test helpers. The app is exercised through the UI while a
 * Playwright route stands in for Supabase. State transitions follow the
 * documented TV-controlled contract, so the same tests can later run against
 * the isolated PGlite server by swapping the transport.
 */

export const defaultPlayers = [
  { id: 'a', name: 'Alice', status: 'alive', connected: true },
  { id: 'b', name: 'Bob', status: 'alive', connected: true },
  { id: 'c', name: 'Charlie', status: 'alive', connected: true },
  { id: 'd', name: 'Dana', status: 'alive', connected: true },
]

export function gameState(phase = 'lobby', overrides = {}) {
  return {
    phase,
    players: defaultPlayers,
    candidates: [],
    eligible: 2,
    received: 0,
    phaseEndsAt: null,
    selectedPlayer: null,
    revealedRole: null,
    defender: null,
    self: {
      id: 'c',
      name: 'Charlie',
      status: 'alive',
      role: 'traitor',
    },
    fellowTraitors: ['Dana'],
    voted: false,
    nightChoices: [],
    nightLocked: false,
    version: 1,
    missionNumber: 0,
    traitorCount: 2,
    autoFlow: true,
    winner: null,
    canSkipTimer: ['mission', 'discussion'].includes(phase),
    ...overrides,
  }
}

export function inSeconds(seconds) {
  return new Date(Date.now() + seconds * 1000).toISOString()
}

function controlResult(state, extra = {}) {
  return {
    applied: true,
    stale: false,
    reason: null,
    phase: state.phase,
    version: state.version,
    missionNumber: state.missionNumber,
    phaseEndsAt: state.phaseEndsAt,
    winner: state.winner,
    autoFlow: state.autoFlow,
    serverTime: new Date().toISOString(),
    ...extra,
  }
}

function advance(state) {
  switch (state.phase) {
    case 'mission':
      state.phase = 'mission_complete'
      state.phaseEndsAt = state.autoFlow ? inSeconds(30) : null
      break
    case 'mission_complete':
      state.phase = 'discussion'
      state.phaseEndsAt = inSeconds(300)
      break
    case 'discussion':
      state.phase = 'vote'
      state.phaseEndsAt = null
      break
    case 'defense':
      state.phase = 'revote'
      state.phaseEndsAt = null
      break
    case 'banishment':
      state.phase = 'revealed'
      state.phaseEndsAt = inSeconds(30)
      state.revealedRole = 'faithful'
      break
    case 'revealed':
      state.phase = 'night'
      state.phaseEndsAt = null
      break
    case 'blindfold':
      state.phase = 'morning'
      state.phaseEndsAt = inSeconds(30)
      break
    case 'morning':
      state.missionNumber += 1
      state.phase = 'mission'
      state.phaseEndsAt = inSeconds(300)
      break
    default:
      break
  }
  state.version += 1
  state.canSkipTimer = state.phase === 'discussion'
}

function applyControl(state, body) {
  const command = body.command_input
  if (command === 'set_traitors') {
    state.traitorCount = Number(body.value_input)
    state.version += 1
  } else if (command === 'assign') {
    state.phase = 'ready'
    state.traitorCount = Number(body.value_input)
    state.autoFlow = false
    state.version += 1
  } else if (command === 'start_game') {
    state.phase = 'mission'
    state.missionNumber = 1
    state.phaseEndsAt = inSeconds(300)
    state.autoFlow = true
    if (body.value_input) state.traitorCount = Number(body.value_input)
    state.version += 1
  } else if (command === 'start_mission') {
    if (['ready', 'morning'].includes(state.phase)) {
      state.phase = 'mission'
      state.missionNumber = state.missionNumber || 1
      state.phaseEndsAt = inSeconds(300)
      state.version += 1
    }
  } else if (command === 'start_discussion') {
    if (state.phase === 'mission_complete') {
      state.phase = 'discussion'
      state.phaseEndsAt = inSeconds(300)
      state.version += 1
      state.canSkipTimer = true
    }
  } else if (command === 'start_night') {
    if (state.phase === 'revealed') {
      state.phase = 'night'
      state.phaseEndsAt = null
      state.version += 1
    }
  } else if (command === 'reveal') {
    if (state.phase === 'banishment') {
      state.phase = 'revealed'
      state.phaseEndsAt = inSeconds(30)
      state.version += 1
    }
  } else if (command === 'skip' || command === 'skip_mission') {
    advance(state)
  }
  return controlResult(state)
}

function applyPlayerSkip(state) {
  if (state.phase === 'mission') {
    state.phase = 'mission_complete'
    state.phaseEndsAt = state.autoFlow ? inSeconds(30) : null
    state.version += 1
  } else if (state.phase === 'discussion') {
    state.phase = 'vote'
    state.phaseEndsAt = null
    state.version += 1
  }
  state.canSkipTimer = ['mission', 'discussion'].includes(state.phase)
  return controlResult(state)
}

export async function joinThroughUi(
  page,
  kind,
  code = 'ABC123',
  name = 'Charlie',
) {
  if (kind === 'tv') {
    await page.getByRole('button', { name: 'TV', exact: true }).click()
    await page.getByRole('button', { name: 'Create game' }).click()
    return
  }
  await page.getByRole('button', { name: 'Player', exact: true }).click()
  await page.getByLabel('Room code').fill(code)
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Join game' }).click()
}

export async function mockGame(
  page,
  kind,
  state,
  {
    join = true,
    code = 'ABC123',
    joinError = () => '',
    createError = () => '',
    stateError = () => '',
    onRequest = () => {},
    onControl = () => {},
    onPlayerSkip = () => {},
    onCommand = () => {},
  } = {},
) {
  await page.route('**/rest/v1/rpc/**', async (route) => {
    const method = route.request().url().split('/').pop().split('?')[0]
    const body = route.request().postDataJSON() || {}
    onRequest(method, body)

    if (method === 'game_create') {
      const message = createError()
      return route.fulfill(
        message
          ? { status: 400, json: { message, code: 'P0001' } }
          : { json: { code, token: 'tv-token' } },
      )
    }
    if (method === 'game_join') {
      const message = joinError()
      return route.fulfill(
        message
          ? { status: 400, json: { message, code: 'P0001' } }
          : {
              json:
                kind === 'player'
                  ? { code, name: 'Charlie' }
                  : { code, token: 'tv-token' },
            },
      )
    }
    if (method === 'game2_state') {
      const message = stateError()
      if (message) {
        return route.fulfill({
          status: 400,
          json: { message, code: 'P0001' },
        })
      }
      return route.fulfill({
        json: { ...state, serverTime: new Date().toISOString() },
      })
    }
    if (method === 'game2_control') {
      const result = applyControl(state, body)
      onControl(body, state)
      return route.fulfill({ json: result })
    }
    if (method === 'game2_player_skip' || method === 'game2_skip_timer') {
      const result = applyPlayerSkip(state)
      onPlayerSkip(body, state)
      return route.fulfill({ json: result })
    }
    if (method === 'game2_command') {
      applyControl(state, body)
      onCommand(body, state)
      return route.fulfill({ json: null })
    }
    onCommand(body, state)
    return route.fulfill({ json: null })
  })

  await page.goto('/')
  if (join) await joinThroughUi(page, kind, code)
}

export async function installFakeAudio(page) {
  await page.addInitScript(() => {
    window.audioEvents = []
    class Param {
      constructor(value = 0) {
        this.value = value
      }
      setValueAtTime() {}
      linearRampToValueAtTime() {}
      exponentialRampToValueAtTime() {}
      setTargetAtTime() {}
      cancelScheduledValues() {}
    }
    class Node {
      connect() {}
      disconnect() {}
    }
    class Oscillator extends Node {
      constructor() {
        super()
        this.frequency = new Param()
      }
      start() {
        window.audioEvents.push('start')
      }
      stop() {
        window.audioEvents.push('stop')
      }
    }
    class Source extends Node {
      constructor() {
        super()
        this.loop = false
      }
      start() {
        window.audioEvents.push('start')
      }
      stop() {
        window.audioEvents.push('stop')
      }
    }
    class FakeAudioContext {
      constructor() {
        this.currentTime = 100
        this.sampleRate = 44100
        this.state = 'running'
        this.destination = new Node()
        window.audioEvents.push('context')
      }
      resume() {
        return Promise.resolve()
      }
      close() {
        return Promise.resolve()
      }
      createGain() {
        return Object.assign(new Node(), { gain: new Param() })
      }
      createOscillator() {
        return new Oscillator()
      }
      createBuffer() {
        return { getChannelData: () => new Float32Array(1) }
      }
      createBufferSource() {
        return Object.assign(new Source(), { buffer: null })
      }
      createBiquadFilter() {
        return Object.assign(new Node(), {
          type: 'bandpass',
          frequency: new Param(),
          Q: new Param(),
        })
      }
      createDynamicsCompressor() {
        return Object.assign(new Node(), {
          threshold: new Param(),
          knee: new Param(),
          ratio: new Param(),
          attack: new Param(),
          release: new Param(),
        })
      }
    }
    window.AudioContext = FakeAudioContext
    window.webkitAudioContext = FakeAudioContext
  })
}
