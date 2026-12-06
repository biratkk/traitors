import { test, expect } from '@playwright/test'
import { joinThroughUi } from './support/game-mocks.js'
import {
  MISSION_PAGES,
  expectMissionPage,
  expectMissionTitle,
  goToMissionPage,
} from './support/tv-mission-pages.js'

// This suite uses the isolated PGlite RPC server started by playwright.config.js.
// It never reads Supabase credentials from the checkout or environment.

const DB =
  process.env.E2E_DB_URL ||
  `http://127.0.0.1:${process.env.E2E_DB_PORT || 54330}`

async function rpc(request, name, args) {
  const response = await request.post(`${DB}/rest/v1/rpc/${name}`, {
    data: args,
  })
  expect(response.ok(), await response.text()).toBeTruthy()
  return response.json()
}

async function expire(request, code, phase) {
  const response = await request.post(`${DB}/__test__/expire`, {
    data: { code, phase },
  })
  expect(response.ok(), await response.text()).toBeTruthy()
  const { expired } = await response.json()
  expect(expired).toBe(1)
}

test('TV and players run a shared game without a host', async ({
  browser,
  request,
}) => {
  test.setTimeout(120_000)
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  })
  let roomCode
  let tvToken

  try {
    const tv = await context.newPage()
    await tv.goto('/')
    await tv.getByRole('button', { name: 'TV', exact: true }).click()
    const [createResponse] = await Promise.all([
      tv.waitForResponse((response) =>
        response.url().includes('/rpc/game_create'),
      ),
      tv.getByRole('button', { name: 'Create game' }).click(),
    ])
    const created = await createResponse.json()
    roomCode = created.code
    tvToken = created.token

    await expect(tv.getByText(/Room code:/)).toContainText(roomCode, {
      timeout: 15_000,
    })
    await expect(tv.getByRole('button', { name: 'Leave' })).toBeVisible()
    await expect(
      tv.getByRole('button', { name: 'Host', exact: true }),
    ).toHaveCount(0)

    const players = []
    for (const name of ['Alice', 'Bob', 'Charlie', 'Dana']) {
      const page = await context.newPage()
      await page.goto('/')
      await joinThroughUi(page, 'player', roomCode, name)
      await expect(
        page.getByText('Look at the TV for the next cue.'),
      ).toBeVisible({ timeout: 15_000 })
      players.push({ name, page })
    }
    await expect(tv.locator('.status-card')).toHaveCount(4, {
      timeout: 15_000,
    })

    await tv.getByLabel('Number of traitors').fill('1')
    await tv.getByRole('button', { name: 'Start game' }).click()
    await expectMissionTitle(tv, 1, 'The Portrait Grid')
    await expectMissionPage(tv, 'Setup')
    await expect(tv.locator('.game-timer')).toBeVisible()

    const tvState = await rpc(request, 'game2_state', {
      code_input: roomCode,
      kind_input: 'tv',
      token_input: tvToken,
    })
    expect(tvState.phase).toBe('mission')
    expect(tvState.missionNumber).toBe(1)
    expect(tvState.autoFlow).toBe(true)
    expect(JSON.stringify(tvState.players)).not.toMatch(/"role"/)
    await expect(tv.getByText(/Your role:/)).toHaveCount(0)

    // The local page arrows are presentation only. They must not bump the
    // shared version or move a running phase deadline.
    for (const title of MISSION_PAGES.slice(1)) {
      await goToMissionPage(tv, title)
    }
    const afterPages = await rpc(request, 'game2_state', {
      code_input: roomCode,
      kind_input: 'tv',
      token_input: tvToken,
    })
    expect(afterPages.version).toBe(tvState.version)
    expect(afterPages.phase).toBe('mission')
    expect(afterPages.phaseEndsAt).toBe(tvState.phaseEndsAt)
    await goToMissionPage(tv, 'Setup')

    const traitors = []
    for (const player of players) {
      await player.page
        .getByRole('button', { name: 'Show my role' })
        .click({ timeout: 15_000 })
      const role = await player.page.getByText(/Your role:/).textContent()
      if (role.includes('Traitor')) traitors.push(player)
    }
    expect(traitors).toHaveLength(1)
    await expect(tv.getByText(/Your role:/)).toHaveCount(0)

    // Move the mission timer into the past. The next TV poll must advance the
    // room through the real server loop, with no manual TV tap.
    await expire(request, roomCode, 'mission')
    await expectMissionPage(tv, 'Challenge')
    await expect(
      tv.getByRole('img', { name: /Four by four colour pattern/ }),
    ).toBeVisible({ timeout: 20_000 })
    await expect(tv.locator('.game-timer')).toBeVisible()

    await expire(request, roomCode, 'mission_complete')
    await expect(
      tv.getByRole('heading', { name: 'The round table' }),
    ).toBeVisible({ timeout: 20_000 })
    await expect(tv.locator('.game-timer')).toBeVisible()

    await expect(
      players[0].page.getByRole('button', { name: 'Skip timer' }),
    ).toBeEnabled({ timeout: 15_000 })
    await players[0].page.getByRole('button', { name: 'Skip timer' }).click()
    await expect(
      players[0].page.getByText('Cast your vote. Your choice is final.'),
    ).toBeVisible({ timeout: 20_000 })
    await expect(
      tv.getByRole('heading', { name: 'Cast your vote' }),
    ).toBeVisible({ timeout: 20_000 })
    await expect(
      players[0].page.getByRole('button', { name: 'Skip timer' }),
    ).toHaveCount(0, { timeout: 15_000 })
  } finally {
    if (roomCode && tvToken) {
      await rpc(request, 'game_close', {
        code_input: roomCode,
        token_input: tvToken,
      }).catch(() => {})
    }
    await context.close()
  }
})

test('the TV start is idempotent and rejects a stale tap', async ({
  request,
}) => {
  const created = await rpc(request, 'game_create', {})
  const code = created.code
  const token = created.token
  try {
    for (const name of ['Alice', 'Bob', 'Charlie']) {
      await rpc(request, 'game_join', {
        code_input: code,
        kind_input: 'player',
        name_input: name,
        token_input: null,
      })
    }
    const state = await rpc(request, 'game2_state', {
      code_input: code,
      kind_input: 'tv',
      token_input: token,
    })
    const started = await rpc(request, 'game2_control', {
      code_input: code,
      token_input: token,
      command_input: 'start_game',
      value_input: '1',
      expected_phase: state.phase,
      expected_version: state.version,
    })
    expect(started.applied).toBe(true)
    expect(started.phase).toBe('mission')

    const repeat = await rpc(request, 'game2_control', {
      code_input: code,
      token_input: token,
      command_input: 'start_game',
      value_input: '1',
      expected_phase: state.phase,
      expected_version: state.version,
    })
    expect(repeat.applied).toBe(false)
    expect(repeat.stale).toBe(true)

    const skip = await rpc(request, 'game2_player_skip', {
      code_input: code,
      name_input: 'Alice',
      expected_phase: started.phase,
      expected_version: started.version,
    })
    expect(skip.applied).toBe(true)
    expect(skip.phase).toBe('mission_complete')

    const scoreWindow = await rpc(request, 'game2_player_skip', {
      code_input: code,
      name_input: 'Alice',
      expected_phase: skip.phase,
      expected_version: skip.version,
    })
    expect(scoreWindow.applied).toBe(false)
    expect(scoreWindow.reason).toBe('That timer cannot be skipped now')
  } finally {
    await rpc(request, 'game_close', {
      code_input: code,
      token_input: token,
    })
  }
})
