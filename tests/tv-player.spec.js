import { test, expect } from '@playwright/test'
import {
  gameState,
  inSeconds,
  installFakeAudio,
  mockGame,
} from './support/game-mocks.js'
import {
  expectMissionPage,
  expectMissionTitle,
  goToMissionPage,
} from './support/tv-mission-pages.js'

test.use({ serviceWorkers: 'block' })

async function ensureTvSoundReady(page) {
  const enable = page.getByRole('button', { name: /^Enable( TV)? sound$/ })
  if ((await enable.count()) > 0) {
    await enable.click()
  }
  await expect(
    page.getByRole('button', { name: /^Test( TV)? sound$/ }),
  ).toBeVisible()
}

test('the landing screen offers only TV and Player', async ({ page }) => {
  await mockGame(page, 'tv', gameState('lobby'), { join: false })
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'TV', exact: true })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Player', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Host', exact: true })).toHaveCount(
    0,
  )
  await expect(
    page.getByText('The TV runs the game. Players join with the room code.'),
  ).toBeVisible()
})

test('the TV sets the traitor count and starts the first mission', async ({
  page,
}) => {
  await installFakeAudio(page)
  const state = gameState('lobby')
  const requests = []
  await mockGame(page, 'tv', state, {
    onRequest: (method, body) => requests.push({ method, body }),
  })

  await expect(page.getByText(/Room code:/)).toContainText('ABC123')
  await expect(
    page.getByRole('heading', { name: 'Set up the game' }),
  ).toBeVisible()
  const count = page.getByLabel('Number of traitors')
  await expect(count).toHaveValue('1')
  await count.fill('1')
  await page.getByRole('button', { name: 'Start game' }).click()

  await expectMissionTitle(page, 1, 'The Portrait Grid')
  await expectMissionPage(page, 'Setup')
  expect(state.phase).toBe('mission')
  expect(state.traitorCount).toBe(1)
  const start = requests.find(
    (request) =>
      (request.method === 'game2_control' &&
        request.body.command_input === 'start_game') ||
      (request.method === 'game2_command' &&
        request.body.command_input === 'assign'),
  )
  expect(start).toBeTruthy()
  await expect
    .poll(() => page.evaluate(() => window.audioEvents.length))
    .toBeGreaterThan(0)
})

test('the TV waits for enough players before it can start', async ({ page }) => {
  const state = gameState('lobby', {
    players: [{ id: 'a', name: 'Alice', status: 'alive', connected: true }],
  })
  await mockGame(page, 'tv', state)
  const start = page.getByRole('button', { name: 'Start game' })
  await expect(start).toBeDisabled()
  await expect(page.getByText(/At least three players/)).toBeVisible()
})

test('the automatic loop advances the TV without a control tap', async ({
  page,
}) => {
  const state = gameState('mission', {
    phaseEndsAt: inSeconds(300),
    missionNumber: 1,
  })
  await mockGame(page, 'tv', state)
  await expectMissionTitle(page, 1, 'The Portrait Grid')
  await expectMissionPage(page, 'Setup')
  await expect(page.locator('.game-timer')).toBeVisible()

  state.phase = 'mission_complete'
  state.phaseEndsAt = inSeconds(30)
  await expectMissionPage(page, 'Challenge')
  await expect(
    page.getByRole('img', { name: /Four by four colour pattern/ }),
  ).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('.game-timer')).toBeVisible()

  state.phase = 'discussion'
  state.phaseEndsAt = inSeconds(300)
  state.canSkipTimer = true
  await expect(
    page.getByRole('heading', { name: 'The round table' }),
  ).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('.game-timer')).toBeVisible()
})

test('manual controls stay optional and follow the current phase', async ({
  page,
}) => {
  const state = gameState('mission', {
    phaseEndsAt: inSeconds(300),
    missionNumber: 1,
  })
  await mockGame(page, 'tv', state)
  const details = page.locator('details.tv-manual')
  await expect(details.getByText('Manual controls')).toBeVisible()
  const skip = page.getByRole('button', { name: 'Skip mission' })
  await expect(skip).not.toBeVisible()
  await details.evaluate((element) => {
    element.open = true
  })
  await expect(skip).toBeVisible()
  await skip.click()
  await expectMissionPage(page, 'Challenge')
  await expect(
    page.getByRole('img', { name: /Four by four colour pattern/ }),
  ).toBeVisible({ timeout: 10_000 })

  await details.evaluate((element) => {
    element.open = true
  })
  const startRound = page.getByRole('button', { name: 'Start round table' })
  await expect(startRound).toBeVisible()
  await startRound.click()
  await expect(
    page.getByRole('heading', { name: 'The round table' }),
  ).toBeVisible({ timeout: 10_000 })
  expect(state.phase).toBe('discussion')
})

test('manual controls cover the round table and the night for an old game', async ({
  page,
}) => {
  const state = gameState('mission_complete', { autoFlow: false })
  await mockGame(page, 'tv', state)
  await expectMissionPage(page, 'Challenge')
  await expect(
    page.getByRole('img', { name: /Four by four colour pattern/ }),
  ).toBeVisible()
  const details = page.locator('details.tv-manual')
  await details.evaluate((element) => {
    element.open = true
  })
  await page.getByRole('button', { name: 'Start round table' }).click()
  await expect(
    page.getByRole('heading', { name: 'The round table' }),
  ).toBeVisible({ timeout: 10_000 })

  state.phase = 'revealed'
  state.revealedRole = 'faithful'
  state.selectedPlayer = 'Alice'
  state.phaseEndsAt = inSeconds(30)
  await expect(
    page.getByRole('heading', { name: 'Alice was a Faithful' }),
  ).toBeVisible({ timeout: 10_000 })
  await details.evaluate((element) => {
    element.open = true
  })
  await page.getByRole('button', { name: 'Let the night begin' }).click()
  await expect(
    page.getByRole('heading', { name: 'Night has fallen' }),
  ).toBeVisible({ timeout: 10_000 })
})

test('the TV rotates the four mission briefs by mission number', async ({
  page,
}) => {
  const state = gameState('mission', {
    missionNumber: 1,
    phaseEndsAt: inSeconds(300),
  })
  await mockGame(page, 'tv', state)
  const expected = [
    'The Portrait Grid',
    'The House Ledger',
    'The Coded Letter',
    'The Courtyard Toss',
    'The Portrait Grid',
  ]

  for (const [index, title] of expected.entries()) {
    state.missionNumber = index + 1
    await expectMissionTitle(page, index + 1, title)
    await expectMissionPage(page, 'Setup')
  }
})

test('the portrait pattern hides when the study clock ends', async ({ page }) => {
  await page.clock.install()
  const state = gameState('mission', {
    missionNumber: 1,
    phaseEndsAt: inSeconds(300),
  })
  await mockGame(page, 'tv', state)
  await expectMissionTitle(page, 1, 'The Portrait Grid')
  const pattern = page.getByRole('img', {
    name: /Four by four colour pattern/,
  })
  await goToMissionPage(page, 'Challenge')
  await expect(pattern).toHaveCount(0)
  await page.getByRole('button', { name: /Start study/ }).click()
  await expect(pattern).toBeVisible()
  await page.clock.fastForward(25_000)
  await expect(pattern).toHaveCount(0)
  await expect(
    page.getByText('Pattern hidden. Build from memory.'),
  ).toBeVisible()
})

test('the ledger key appears only in the score window', async ({ page }) => {
  const state = gameState('mission', {
    missionNumber: 2,
    phaseEndsAt: inSeconds(300),
  })
  await mockGame(page, 'tv', state)
  await expectMissionTitle(page, 2, 'The House Ledger')
  await goToMissionPage(page, 'Challenge')
  await expect(page.locator('.tv-ledger-letter.is-hidden')).toHaveCount(6)
  await expect(page.locator('.tv-ledger-letter:not(.is-hidden)')).toHaveCount(0)

  state.phase = 'mission_complete'
  state.phaseEndsAt = inSeconds(30)
  await expectMissionPage(page, 'Challenge')
  await expect(page.locator('.tv-ledger-letter:not(.is-hidden)')).toHaveCount(
    6,
    { timeout: 10_000 },
  )
})

test('the TV test sound plays a local cue', async ({ page }) => {
  await installFakeAudio(page)
  await mockGame(page, 'tv', gameState('lobby'))
  await ensureTvSoundReady(page)
  const starts = () =>
    page.evaluate(
      () => window.audioEvents.filter((event) => event === 'start').length,
    )
  const before = await starts()
  await page.getByRole('button', { name: /^Test( TV)? sound$/ }).click()
  await expect.poll(starts).toBeGreaterThan(before)
})

test('the TV mute control silences phase cues', async ({ page }) => {
  await installFakeAudio(page)
  const state = gameState('lobby')
  await mockGame(page, 'tv', state)
  await ensureTvSoundReady(page)
  const starts = () =>
    page.evaluate(
      () => window.audioEvents.filter((event) => event === 'start').length,
    )
  await expect.poll(starts).toBeGreaterThan(0)

  state.phase = 'discussion'
  state.phaseEndsAt = inSeconds(300)
  await expect(
    page.getByRole('heading', { name: 'The round table' }),
  ).toBeVisible({ timeout: 10_000 })
  await expect.poll(starts).toBeGreaterThan(0)

  const sound = page.getByRole('button', {
    name: 'TV sound',
    exact: true,
  })
  const before = await sound.getAttribute('aria-pressed')
  await sound.click()
  await expect(sound).not.toHaveAttribute('aria-pressed', before)
  const mutedStarts = await starts()

  state.phase = 'night'
  state.phaseEndsAt = null
  await expect(
    page.getByRole('heading', { name: 'Night has fallen' }),
  ).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(500)
  expect(await starts()).toBe(mutedStarts)
})

test('ordinary polling does not replay the TV cue', async ({ page }) => {
  await installFakeAudio(page)
  const state = gameState('lobby')
  await mockGame(page, 'tv', state)
  await ensureTvSoundReady(page)
  const starts = () =>
    page.evaluate(
      () => window.audioEvents.filter((event) => event === 'start').length,
    )
  await expect.poll(starts).toBeGreaterThan(0)

  state.phase = 'discussion'
  state.phaseEndsAt = inSeconds(300)
  state.canSkipTimer = true
  await expect(
    page.getByRole('heading', { name: 'The round table' }),
  ).toBeVisible({ timeout: 10_000 })
  const cued = await starts()
  expect(cued).toBeGreaterThan(0)

  await page.waitForTimeout(2500)
  expect(await starts()).toBe(cued)
})

test('players do not get TV sound controls or cues', async ({ page }) => {
  await installFakeAudio(page)
  await mockGame(page, 'player', gameState('ready'))
  await expect(page.getByText('Look at the TV for the next cue.')).toBeVisible()
  await expect(page.getByRole('group', { name: 'TV sound' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /sound/i })).toHaveCount(0)
  const soundEvents = await page.evaluate(
    () =>
      window.audioEvents.filter(
        (event) => event === 'context' || event === 'start',
      ).length,
  )
  expect(soundEvents).toBe(0)
})

test('roles stay private until the player reveals them', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    serviceWorkers: 'block',
  })
  try {
    const state = gameState('ready', {
      players: [
        { id: 'a', name: 'Alice', status: 'alive', connected: true, role: 'traitor' },
        { id: 'b', name: 'Bob', status: 'alive', connected: true, role: 'faithful' },
        { id: 'c', name: 'Charlie', status: 'alive', connected: true, role: 'faithful' },
        { id: 'd', name: 'Dana', status: 'alive', connected: true, role: 'faithful' },
      ],
      self: {
        id: 'c',
        name: 'Charlie',
        status: 'alive',
        role: 'faithful',
      },
      fellowTraitors: [],
    })
    const tv = await context.newPage()
    const player = await context.newPage()
    await mockGame(tv, 'tv', state)
    await mockGame(player, 'player', state)

    await expect(tv.getByRole('heading', { name: 'Roles are assigned' })).toBeVisible()
    await expect(tv.getByText(/Your role:|Traitor|Faithful/)).toHaveCount(0)
    await expect(player.getByText(/Your role:/)).toHaveCount(0)
    await expect(player.getByText(/Other traitors:/)).toHaveCount(0)
    await player.getByRole('button', { name: 'Show my role' }).click()
    await expect(player.getByText('Your role: Faithful')).toBeVisible()
    await expect(tv.getByText('Your role: Faithful')).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('a player skips the mission and round table, not the score window', async ({
  page,
}) => {
  const state = gameState('mission', {
    phaseEndsAt: inSeconds(300),
    missionNumber: 1,
  })
  const requests = []
  await mockGame(page, 'player', state, {
    onRequest: (method, body) => requests.push({ method, body }),
  })
  await expect(
    page.getByText('Look at the TV for mission instructions.'),
  ).toBeVisible()
  await expect(page.locator('.pv-timer')).toBeVisible()
  const skip = page.getByRole('button', { name: 'Skip timer' })
  await expect(skip).toBeEnabled()
  await skip.click()
  await expect(
    page.getByText(
      'The mission is complete. The TV will show when the round table begins.',
    ),
  ).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('button', { name: 'Skip timer' })).toHaveCount(0)

  state.phase = 'discussion'
  state.phaseEndsAt = inSeconds(300)
  state.canSkipTimer = true
  await expect(
    page.getByText('Discuss who should be banished. Watch the TV for the timer.'),
  ).toBeVisible({ timeout: 10_000 })
  await expect(skip).toBeEnabled()
  await skip.click()
  await expect(
    page.getByText('Cast your vote. Your choice is final.'),
  ).toBeVisible({ timeout: 10_000 })
  expect(
    requests.filter(
      (request) =>
        request.method === 'game2_player_skip' ||
        request.method === 'game2_skip_timer',
    ),
  ).toHaveLength(2)

  state.phase = 'vote'
  state.phaseEndsAt = null
  state.canSkipTimer = false
  await expect(page.getByRole('button', { name: 'Skip timer' })).toHaveCount(0)
})

test('the phone layout keeps its controls on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const state = gameState('discussion', {
    phaseEndsAt: inSeconds(300),
    canSkipTimer: true,
  })
  await mockGame(page, 'player', state)
  await expect(page.locator('.pv-screen')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Skip timer' })).toBeVisible()
  await expect(page.getByText('Alive')).toBeVisible()
  const sizes = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }))
  expect(sizes.document).toBeLessThanOrEqual(sizes.viewport + 1)
  for (const name of ['Leave', 'Skip timer']) {
    const box = await page.getByRole('button', { name }).boundingBox()
    expect(box.height).toBeGreaterThanOrEqual(44)
  }
})

test('the player footer stays in flow and does not cover content', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 640 })
  const state = gameState('discussion', {
    phaseEndsAt: inSeconds(300),
    canSkipTimer: true,
  })
  await mockGame(page, 'player', state)
  const footer = page.locator('.pv-footer')
  await footer.scrollIntoViewIfNeeded()
  const position = await footer.evaluate(
    (element) => getComputedStyle(element).position,
  )
  expect(position).not.toBe('sticky')
  expect(position).not.toBe('fixed')
  const instructionBox = await page.locator('.pv-instruction').boundingBox()
  const footerBox = await footer.boundingBox()
  expect(instructionBox).not.toBeNull()
  expect(footerBox).not.toBeNull()
  expect(instructionBox.y + instructionBox.height).toBeLessThanOrEqual(
    footerBox.y + 1,
  )
})

test('the TV player rail keeps readable rows and distinct tokens', async ({
  page,
}) => {
  const state = gameState('mission', {
    phaseEndsAt: inSeconds(300),
    missionNumber: 1,
  })
  await mockGame(page, 'tv', state)
  const cards = page.locator('.status-card')
  await expect(cards).toHaveCount(4)
  const heights = await cards.evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect().height),
  )
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(44)
  const colors = await page
    .locator('.status-card .player-token')
    .evaluateAll((elements) =>
      elements.map((element) => getComputedStyle(element).backgroundColor),
    )
  expect(new Set(colors).size).toBe(4)
})

test('player tokens match between the TV and the phone ballot', async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    serviceWorkers: 'block',
  })
  try {
    const state = gameState('vote', {
      candidates: [],
      voted: false,
      canSkipTimer: false,
    })
    const tv = await context.newPage()
    const player = await context.newPage()
    await mockGame(tv, 'tv', state)
    await mockGame(player, 'player', state)

    const tvColor = await tv
      .locator('.player-token[data-player-id="a"]')
      .evaluate((element) => getComputedStyle(element).backgroundColor)
    const phoneColor = await player
      .locator('.pv-target .player-token[data-player-id="a"]')
      .evaluate((element) => getComputedStyle(element).backgroundColor)
    expect(phoneColor).toBe(tvColor)
  } finally {
    await context.close()
  }
})

test('a TV rejoin keeps the room code and offers no role control', async ({
  page,
}) => {
  const requests = []
  const state = gameState('lobby')
  await mockGame(page, 'tv', state, {
    onRequest: (method, body) => requests.push({ method, body }),
  })
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
  await page.getByRole('button', { name: 'TV', exact: true }).click()
  await page.getByLabel('Room code').fill('XYZ987')
  await page.getByRole('button', { name: 'Rejoin game' }).click()
  const join = requests.find((request) => request.method === 'game_join')
  expect(join.body).toMatchObject({
    code_input: 'XYZ987',
    kind_input: 'tv',
    token_input: null,
  })
  await expect(page.getByText(/Room code:/)).toContainText('ABC123')
  await expect(page.getByText(/Your role:/)).toHaveCount(0)
})
