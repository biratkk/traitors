import { test, expect } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

const players = [
  { id: 'a', name: 'Alice', status: 'alive', connected: true },
  { id: 'b', name: 'Bob', status: 'alive', connected: true },
  { id: 'c', name: 'Charlie', status: 'alive', connected: true },
  { id: 'd', name: 'Dana', status: 'alive', connected: true },
]

async function joinThroughUi(page, kind) {
  const role = kind === 'tv' ? 'TV' : kind === 'host' ? 'Host' : 'Player'
  await page.getByRole('button', { name: role, exact: true }).click()
  if (kind === 'tv') {
    await page.getByRole('button', { name: 'Create game' }).click()
    return
  }
  await page.getByLabel('Room code').fill('ABC123')
  if (kind === 'player') await page.getByLabel('Your name').fill('Charlie')
  await page.getByRole('button', { name: 'Join game' }).click()
}

async function mockGame(
  page,
  kind,
  state,
  onCommand = () => {},
  {
    join = true,
    joinError = () => '',
    createError = () => '',
    stateError = () => '',
    joinDelay = () => 0,
    createDelay = () => 0,
    stateDelay = () => 0,
    onRequest = () => {},
  } = {},
) {
  async function respond(route, response, delay) {
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
    try {
      await route.fulfill(response)
    } catch (error) {
      if (delay === 0) throw error
    }
  }

  await page.route('**/rest/v1/rpc/**', async (route) => {
    const method = route.request().url().split('/').pop()
    const body = route.request().postDataJSON()
    onRequest(method, body)
    if (method === 'game_create') {
      const message = createError()
      await respond(
        route,
        message
          ? { status: 400, json: { message, code: 'P0001' } }
          : { json: { code: 'ABC123', token: 'test-token' } },
        createDelay(),
      )
    } else if (method === 'game_join') {
      const message = joinError()
      await respond(
        route,
        message
          ? { status: 400, json: { message, code: 'P0001' } }
          : {
              json:
                kind === 'player'
                  ? { code: 'ABC123', name: 'Charlie' }
                  : { code: 'ABC123', token: 'test-token' },
            },
        joinDelay(),
      )
    } else if (method === 'game2_state') {
      const message = stateError()
      const response = message
        ? { status: 400, json: { message, code: 'P0001' } }
        : { json: { ...state, serverTime: new Date().toISOString() } }
      await respond(route, response, stateDelay())
    } else {
      onCommand(method, body)
      await route.fulfill({ json: null })
    }
  })
  await page.goto('/')
  if (join) await joinThroughUi(page, kind)
}

function baseState(phase) {
  return {
    phase,
    players,
    candidates: [],
    eligible: 2,
    received: 0,
    phaseEndsAt: null,
    selectedPlayer: null,
    revealedRole: null,
    self: { id: 'c', name: 'Charlie', status: 'alive', role: 'traitor' },
    fellowTraitors: ['Dana'],
    voted: false,
    nightChoices: [],
    nightLocked: false,
  }
}

test('TV displays the current prompt and player status without game controls', async ({
  page,
}) => {
  const state = baseState('defense')
  state.defender = 'Alice'
  state.phaseEndsAt = new Date(Date.now() + 60_000).toISOString()
  await mockGame(page, 'tv', state)
  await expect(
    page.getByRole('heading', { name: 'Alice, defend yourself' }),
  ).toBeVisible()
  await expect(page.locator('.game-timer')).toBeVisible()
  await expect(page.getByRole('button')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Leave' })).toBeVisible()
  await expect(page.getByText('Room code:')).toBeVisible()
  await expect(page.locator('.status-card')).toHaveCount(4)
  const sizes = await page.evaluate(() => ({
    prompt: document.querySelector('.tv-prompt').getBoundingClientRect().width,
    screen: document.querySelector('.tv-view').getBoundingClientRect().width,
  }))
  expect(sizes.prompt / sizes.screen).toBeCloseTo(0.8, 1)
  state.phase = 'banishment'
  state.selectedPlayer = 'Alice'
  state.phaseEndsAt = null
  await expect(
    page.getByRole('heading', { name: 'Alice, please stand' }),
  ).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText(/was a Faithful/)).toHaveCount(0)
  state.phase = 'revealed'
  state.revealedRole = 'faithful'
  await expect(
    page.getByRole('heading', { name: 'Alice was a Faithful' }),
  ).toBeVisible({ timeout: 10_000 })
  state.phase = 'morning'
  state.selectedPlayer = 'Bob'
  await expect(page.getByText(/Bob was murdered/)).toBeVisible({
    timeout: 10_000,
  })
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
})

test('a revote offers only tied players and the selected player reveals privately', async ({
  page,
}) => {
  const state = baseState('revote')
  state.candidates = [players[0], players[1]]
  await mockGame(page, 'player', state, (method, body) => {
    if (method === 'game2_vote') {
      expect(body.target_input).toBe('a')
      state.phase = 'banishment'
      state.isSelected = true
      state.selectedPlayer = 'Charlie'
    }
    if (method === 'game2_reveal') {
      state.phase = 'revealed'
      state.isSelected = false
      state.self = { ...state.self, status: 'banished' }
    }
  })
  await expect(
    page.getByRole('button', { name: 'Alice', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Bob', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Dana', exact: true }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Alice', exact: true }).click()
  await expect(
    page.getByText('Private prompt. Do not read this aloud.'),
  ).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Reveal my role' }).click()
  await expect(page.getByText('You have been banished.')).toBeVisible({
    timeout: 10_000,
  })
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
})

test('traitors see each other’s choices and lock only after agreement', async ({
  page,
}) => {
  const state = baseState('night')
  state.nightChoices = [
    { name: 'Dana', targetId: 'a', targetName: 'Alice', locked: false },
  ]
  await mockGame(page, 'player', state, (method, body) => {
    if (method === 'game2_night_choice') {
      state.nightChoices = [
        state.nightChoices[0],
        {
          name: 'Charlie',
          targetId: body.target_input,
          targetName: players.find((p) => p.id === body.target_input).name,
          locked: false,
        },
      ]
    }
    if (method === 'game2_night_lock') state.phase = 'blindfold'
  })
  await expect(page.getByText('Dana: Alice')).toBeVisible()
  await page.getByRole('button', { name: 'Bob', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Lock in' })).toBeDisabled()
  await page.getByRole('button', { name: 'Alice', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Lock in' })).toBeEnabled({
    timeout: 10_000,
  })
  await page.getByRole('button', { name: 'Lock in' }).click()
  await expect(page.getByText(/put your blindfolds back on/i)).toBeVisible({
    timeout: 10_000,
  })
})

test('host starts a night mix, plays the knife, fades it, and plays birds', async ({
  page,
}) => {
  const state = baseState('revealed')
  state.selectedPlayer = 'Alice'
  state.revealedRole = 'faithful'
  await page.addInitScript(() => {
    window.audioEvents = []
    class FakeAudioContext {
      state = 'running'
      currentTime = 100
      destination = {}
      resume() {
        return Promise.resolve()
      }
      close() {
        return Promise.resolve()
      }
      decodeAudioData() {
        return Promise.resolve({})
      }
      createBufferSource() {
        return {
          connect() {},
          disconnect() {},
          start() {
            window.audioEvents.push('start')
          },
          stop() {
            window.audioEvents.push('stop')
          },
        }
      }
      createGain() {
        return {
          connect() {},
          disconnect() {},
          gain: {
            value: 1,
            cancelScheduledValues() {},
            setValueAtTime(value, time) {
              window.audioEvents.push(['set', value, time])
            },
            linearRampToValueAtTime(value, time) {
              window.audioEvents.push(['ramp', value, time])
            },
          },
        }
      }
    }
    window.AudioContext = FakeAudioContext
  })
  const requested = []
  await page.route('**/sounds/**', async (route) => {
    requested.push(route.request().url())
    await route.fulfill({ status: 200, body: 'audio' })
  })
  await mockGame(page, 'host', state, (method, body) => {
    if (method === 'game2_command' && body.command_input === 'start_night')
      state.phase = 'night'
  })
  await expect(
    page.getByRole('button', { name: 'Let the night begin' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Let the night begin' }).click()
  await expect(
    page.getByRole('heading', { name: 'Night has fallen' }),
  ).toBeVisible({ timeout: 10_000 })
  await expect
    .poll(() =>
      page.evaluate(
        () => window.audioEvents.filter((event) => event === 'start').length,
      ),
    )
    .toBe(3)
  expect(requested.some((url) => url.includes('2658.wav'))).toBeTruthy()
  expect(requested.some((url) => url.includes('2152.mp3'))).toBeTruthy()
  state.phase = 'blindfold'
  state.phaseEndsAt = new Date(Date.now() + 40_000).toISOString()
  await expect(
    page.getByRole('heading', { name: 'Traitors, cover your eyes' }),
  ).toBeVisible({ timeout: 10_000 })
  await expect
    .poll(() =>
      page.evaluate(
        () => window.audioEvents.filter((event) => event === 'start').length,
      ),
    )
    .toBe(4)
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.audioEvents.filter(
            (event) => Array.isArray(event) && event[0] === 'ramp',
          ).length,
      ),
    )
    .toBe(3)
  state.phase = 'morning'
  state.phaseEndsAt = null
  state.selectedPlayer = 'Bob'
  await expect(
    page.getByRole('heading', { name: 'An empty seat at breakfast' }),
  ).toBeVisible({ timeout: 10_000 })
  await expect
    .poll(() =>
      page.evaluate(
        () => window.audioEvents.filter((event) => event === 'start').length,
      ),
    )
    .toBe(5)
})

test('host starts the round table after the mission', async ({ page }) => {
  const state = baseState('mission_complete')
  await mockGame(page, 'host', state, (method, body) => {
    if (
      method === 'game2_command' &&
      body.command_input === 'start_discussion'
    ) {
      state.phase = 'discussion'
      state.phaseEndsAt = new Date(Date.now() + 300_000).toISOString()
    }
  })
  await expect(
    page.getByRole('heading', { name: 'Mission complete' }),
  ).toBeVisible()
  await expect(page.locator('.game-timer')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Start round table' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Leave' })).toBeVisible()
  await page.getByRole('button', { name: 'Start round table' }).click()
  await expect(
    page.getByRole('heading', { name: 'The round table' }),
  ).toBeVisible()
  await expect(page.locator('.game-timer')).toBeVisible()
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
})

test('an old saved identity does not skip the landing screen', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'traitors-v2-session',
      JSON.stringify({ kind: 'tv', code: 'OLD123', token: 'old-token' }),
    )
  })
  await mockGame(page, 'player', baseState('ready'), () => {}, { join: false })
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  await joinThroughUi(page, 'player')
  await expect(
    page.getByText('Look at the TV and wait for the host.'),
  ).toBeVisible()
})

test('a reload returns to the landing screen and the player joins again', async ({
  page,
}) => {
  await mockGame(page, 'player', baseState('ready'))
  await expect(
    page.getByText('Look at the TV and wait for the host.'),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  await joinThroughUi(page, 'player')
  await expect(
    page.getByText('Look at the TV and wait for the host.'),
  ).toBeVisible()
})

test('tabs in one browser context choose independent roles', async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:4173',
    serviceWorkers: 'block',
  })
  try {
    const host = await context.newPage()
    const player = await context.newPage()
    await mockGame(host, 'host', baseState('lobby'))
    await mockGame(player, 'player', baseState('lobby'))
    await expect(
      host.getByRole('button', { name: 'Assign roles' }),
    ).toBeVisible()
    await expect(
      player.getByText('Look at the TV and wait for the host.'),
    ).toBeVisible()
    await expect(host.getByRole('button', { name: 'Leave' })).toBeVisible()
    await expect(player.getByRole('button', { name: 'Leave' })).toBeVisible()
  } finally {
    await context.close()
  }
})

test('an expired room code shows a join error and can be retried', async ({
  page,
}) => {
  let joinError = 'This game has expired. Create a new game.'
  await mockGame(page, 'player', baseState('ready'), () => {}, {
    join: false,
    joinError: () => joinError,
  })
  await page.getByRole('button', { name: 'Player', exact: true }).click()
  await page.getByLabel('Room code').fill('OLD123')
  await page.getByLabel('Your name').fill('Charlie')
  await page.getByRole('button', { name: 'Join game' }).click()
  await expect(page.getByRole('alert')).toContainText(
    'This game has expired',
  )
  joinError = ''
  await page.getByLabel('Room code').fill('ABC123')
  await page.getByRole('button', { name: 'Join game' }).click()
  await expect(
    page.getByText('Look at the TV and wait for the host.'),
  ).toBeVisible()
})

test('a terminal polling expiry is visible with leave and no retry', async ({
  page,
}) => {
  let pollingError = ''
  await mockGame(page, 'host', baseState('ready'), () => {}, {
    stateError: () => pollingError,
  })
  await expect(
    page.getByRole('heading', { name: 'The mission awaits' }),
  ).toBeVisible()
  pollingError = 'This game has expired. Create a new game.'
  await expect(page.getByRole('alert')).toContainText('This game has expired', {
    timeout: 10_000,
  })
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Leave' })).toBeVisible()
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
})

test('a transient polling error retries and clears the alert', async ({
  page,
}) => {
  let pollingError = ''
  await mockGame(page, 'host', baseState('ready'), () => {}, {
    stateError: () => pollingError,
  })
  await expect(
    page.getByRole('heading', { name: 'The mission awaits' }),
  ).toBeVisible()
  pollingError = 'Connection timed out. Check the connection and try again.'
  await expect(page.getByRole('alert')).toContainText('Connection timed out', {
    timeout: 10_000,
  })
  pollingError = ''
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'The mission awaits' }),
  ).toBeVisible()
})

test('the TV rejoins with game_join and Leave keeps the game', async ({
  page,
}) => {
  const requests = []
  await mockGame(page, 'tv', baseState('lobby'), () => {}, {
    onRequest: (method, body) => requests.push({ method, body }),
  })
  await expect(page.getByText(/Room code:/)).toContainText('ABC123')
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  expect(requests.some((request) => request.method === 'game_close')).toBe(
    false,
  )
  await page.getByRole('button', { name: 'TV', exact: true }).click()
  await page.getByLabel('Room code').fill('XYZ987')
  await page.getByRole('button', { name: 'Rejoin game' }).click()
  const joinRequest = requests.find(
    (request) => request.method === 'game_join',
  )
  expect(joinRequest?.body).toMatchObject({
    code_input: 'XYZ987',
    kind_input: 'tv',
    token_input: null,
  })
  await expect(page.getByText(/Room code:/)).toContainText('ABC123')
  await expect(page.getByRole('button', { name: 'Leave' })).toBeVisible()
})

test('Back during deferred join or create ignores late results and errors', async ({
  page,
}) => {
  const state = baseState('ready')
  await mockGame(page, 'player', state, () => {}, {
    join: false,
    joinDelay: () => 500,
    createDelay: () => 500,
    createError: () => 'This game has expired. Create a new game.',
  })

  await page.getByRole('button', { name: 'Player', exact: true }).click()
  await page.getByLabel('Room code').fill('ABC123')
  await page.getByLabel('Your name').fill('Charlie')
  await page.getByRole('button', { name: 'Join game' }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  await page.waitForTimeout(700)
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page.getByRole('button', { name: 'TV', exact: true }).click()
  await page.getByRole('button', { name: 'Create game' }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: 'TV', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a join timeout shows an actionable error and can be retried', async ({
  page,
}) => {
  let attempts = 0
  await mockGame(page, 'player', baseState('ready'), () => {}, {
    join: false,
    joinDelay: () => {
      attempts += 1
      return attempts === 1 ? 6000 : 0
    },
  })
  await page.getByRole('button', { name: 'Player', exact: true }).click()
  await page.getByLabel('Room code').fill('ABC123')
  await page.getByLabel('Your name').fill('Charlie')
  await page.getByRole('button', { name: 'Join game' }).click()
  await expect(page.getByRole('alert')).toContainText('Connection timed out', {
    timeout: 8000,
  })
  await page.getByRole('button', { name: 'Join game' }).click()
  await expect(
    page.getByText('Look at the TV and wait for the host.'),
  ).toBeVisible()
})

test('a late state poll cannot overwrite after Leave and rejoin', async ({
  page,
}) => {
  const state = baseState('ready')
  let delayNextState = false
  let stateRequestStarted
  const delayedState = new Promise((resolve) => {
    stateRequestStarted = resolve
  })
  await mockGame(page, 'player', state, () => {}, {
    stateDelay: () => {
      if (!delayNextState) return 0
      delayNextState = false
      stateRequestStarted()
      return 1500
    },
  })
  await expect(
    page.getByText('Look at the TV and wait for the host.'),
  ).toBeVisible()

  delayNextState = true
  await delayedState
  state.phase = 'discussion'
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  await page.getByRole('button', { name: 'Player', exact: true }).click()
  await page.getByLabel('Room code').fill('ABC123')
  await page.getByLabel('Your name').fill('Charlie')
  await page.getByRole('button', { name: 'Join game' }).click()
  await expect(
    page.getByText('Discuss who should be banished. Watch the TV for the timer.'),
  ).toBeVisible()
  await page.waitForTimeout(1700)
  await expect(
    page.getByText('Discuss who should be banished. Watch the TV for the timer.'),
  ).toBeVisible()
  await expect(
    page.getByText('Look at the TV and wait for the host.'),
  ).toHaveCount(0)
})

test('a player rejoins with the same vote after reload', async ({ page }) => {
  const state = baseState('vote')
  await mockGame(page, 'player', state, (method) => {
    if (method === 'game2_vote') state.voted = true
  })
  await page.getByRole('button', { name: 'Alice', exact: true }).click()
  await expect(
    page.getByText('Your vote is locked. Wait for the other players.'),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  await joinThroughUi(page, 'player')
  await expect(
    page.getByText('Your vote is locked. Wait for the other players.'),
  ).toBeVisible()
})

test('host and TV screens do not render secret roles from state', async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:4173',
    serviceWorkers: 'block',
  })
  try {
    const state = baseState('ready')
    state.players = players.map((player, index) => ({
      ...player,
      role: index < 2 ? 'traitor' : 'faithful',
    }))
    const host = await context.newPage()
    const tv = await context.newPage()
    await mockGame(host, 'host', state)
    await mockGame(tv, 'tv', state)
    await expect(
      host.getByRole('heading', { name: 'The mission awaits' }),
    ).toBeVisible()
    await expect(
      tv.getByRole('heading', { name: 'The mission awaits' }),
    ).toBeVisible()
    await expect(
      host.getByText(/Your role:|Traitor|Faithful/),
    ).toHaveCount(0)
    await expect(tv.getByText(/Your role:|Traitor|Faithful/)).toHaveCount(0)
  } finally {
    await context.close()
  }
})
