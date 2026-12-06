import { test, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY

test('TV, host and players share a game and recover their state', async ({
  browser,
}) => {
  test.skip(!url || !key, 'Supabase test credentials are not configured')
  test.setTimeout(120_000)
  let context
  let roomCode
  let tvToken
  let hostToken

  async function open() {
    const page = await context.newPage()
    await page.goto('http://127.0.0.1:4173/')
    return page
  }

  async function waitForRpc(page, name, action) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (result) =>
          result.request().method() === 'POST' &&
          result.url().includes(`/rpc/${name}`),
      ),
      action(),
    ])
    return response.json()
  }

  async function createTv(page) {
    const result = await waitForRpc(page, 'game_create', async () => {
      await page.getByRole('button', { name: 'TV', exact: true }).click()
      await page.getByRole('button', { name: 'Create game' }).click()
    })
    roomCode = result.code
    tvToken = result.token
  }

  async function joinTv(page) {
    const result = await waitForRpc(page, 'game_join', async () => {
      await page.getByRole('button', { name: 'TV', exact: true }).click()
      await page.getByLabel('Room code').fill(roomCode)
      await page.getByRole('button', { name: 'Rejoin game' }).click()
    })
    tvToken = result.token || tvToken
  }

  async function joinHost(page) {
    const result = await waitForRpc(page, 'game_join', async () => {
      await page.getByRole('button', { name: 'Host', exact: true }).click()
      await page.getByLabel('Room code').fill(roomCode)
      await page.getByRole('button', { name: 'Join game' }).click()
    })
    hostToken = result.token || hostToken
  }

  async function joinPlayer(page, name) {
    await waitForRpc(page, 'game_join', async () => {
      await page.getByRole('button', { name: 'Player', exact: true }).click()
      await page.getByLabel('Room code').fill(roomCode)
      await page.getByLabel('Your name').fill(name)
      await page.getByRole('button', { name: 'Join game' }).click()
    })
  }

  try {
    context = await browser.newContext({
      viewport: { width: 1024, height: 768 },
    })
    const client = createClient(url, key)
    const privateTable = await client.from('game_players').select('*')
    expect(privateTable.error).not.toBeNull()

    const tv = await open()
    await createTv(tv)
    await expect(tv.getByText(/Room code:/)).toContainText(roomCode, {
      timeout: 15_000,
    })
    await expect(tv.getByRole('button', { name: 'Leave' })).toBeVisible()
    await expect(tv.getByRole('button')).toHaveCount(1)

    await tv.getByRole('button', { name: 'Leave' }).click()
    await expect(tv.getByRole('heading', { name: 'I am...' })).toBeVisible()
    await joinTv(tv)
    await expect(tv.getByText(/Room code:/)).toContainText(roomCode, {
      timeout: 15_000,
    })

    const host = await open()
    await joinHost(host)
    await expect(
      host.getByRole('button', { name: 'Assign roles' }),
    ).toBeVisible({ timeout: 15_000 })
    await expect(host.getByText(/Room code:/)).toHaveCount(0)

    await host.getByRole('button', { name: 'Leave' }).click()
    await expect(host.getByRole('heading', { name: 'I am...' })).toBeVisible()
    await joinHost(host)
    await expect(
      host.getByRole('button', { name: 'Assign roles' }),
    ).toBeVisible({ timeout: 15_000 })

    const legacyAction = await client.rpc('game_command', {
      code_input: roomCode,
      token_input: hostToken,
      command_input: 'day',
      value_input: null,
    })
    expect(legacyAction.error).not.toBeNull()
    const tvAction = await client.rpc('game2_command', {
      code_input: roomCode,
      token_input: tvToken,
      command_input: 'assign',
      value_input: '2',
    })
    expect(tvAction.error).not.toBeNull()

    const players = []
    for (const name of ['Alice', 'Bob', 'Charlie', 'Dana']) {
      const page = await open()
      await joinPlayer(page, name)
      await expect(
        page.getByText('Look at the TV and wait for the host.'),
      ).toBeVisible({ timeout: 15_000 })
      players.push({ name, page })
    }
    await expect(host.locator('.status-card')).toHaveCount(4, {
      timeout: 15_000,
    })
    await expect(
      tv.locator('.status-card').filter({ hasText: 'Alice' }),
    ).toContainText('Connected')
    await host.getByRole('button', { name: 'Assign roles' }).click()
    await expect(
      host.getByRole('button', { name: 'Start next mission' }),
    ).toBeVisible({ timeout: 15_000 })
    const prematureNight = await client.rpc('game2_command', {
      code_input: roomCode,
      token_input: hostToken,
      command_input: 'start_night',
      value_input: null,
    })
    expect(prematureNight.error).not.toBeNull()
    const traitors = []
    for (const player of players) {
      await player.page
        .getByRole('button', { name: 'Show my role' })
        .click({ timeout: 15_000 })
      const role = await player.page.getByText(/Your role:/).textContent()
      if (role.includes('Traitor')) traitors.push(player)
    }
    expect(traitors).toHaveLength(2)
    await expect(host.getByText(/Your role:/)).toHaveCount(0)
    await traitors[0].page.getByRole('button', { name: 'Hide my role' }).click()
    await expect(traitors[0].page.getByText(/Your role:/)).toHaveCount(0)
    await traitors[0].page.reload()
    await expect(
      traitors[0].page.getByRole('heading', { name: 'I am...' }),
    ).toBeVisible()
    await joinPlayer(traitors[0].page, traitors[0].name)
    await traitors[0].page
      .getByRole('button', { name: 'Show my role' })
      .click({ timeout: 15_000 })
    await expect(traitors[0].page.getByText('Your role: Traitor')).toBeVisible()
    await traitors[0].page.route('**/rest/v1/rpc/game2_state', (route) =>
      route.abort(),
    )
    await expect(traitors[0].page.getByText('Reconnecting...')).toBeVisible({
      timeout: 15_000,
    })
    await expect(traitors[0].page.getByRole('alert')).toBeVisible({
      timeout: 15_000,
    })
    await traitors[0].page.unroute('**/rest/v1/rpc/game2_state')
    await expect(
      traitors[0].page.getByText('Connected', { exact: true }),
    ).toBeVisible({ timeout: 15_000 })
    await host.getByRole('button', { name: 'Start next mission' }).click()
    await expect(
      tv.getByRole('heading', { name: 'Mission in progress' }),
    ).toBeVisible({ timeout: 15_000 })
    await expect(tv.locator('.game-timer')).toBeVisible()
    await host.getByRole('button', { name: 'Skip mission' }).click()
    await expect(
      tv.getByRole('heading', { name: 'Mission complete' }),
    ).toBeVisible({ timeout: 15_000 })
    await expect(tv.locator('.game-timer')).toHaveCount(0)
    await expect(
      players[0].page.getByText(
        'The mission is complete. Wait for the host to start the round table.',
      ),
    ).toBeVisible({ timeout: 15_000 })
    await host.getByRole('button', { name: 'Start round table' }).click()
    await expect(
      tv.getByRole('heading', { name: 'The round table' }),
    ).toBeVisible({ timeout: 15_000 })
    await expect(tv.locator('.game-timer')).toBeVisible()
    await expect(host.getByRole('button')).toHaveCount(1)
    await expect(tv.getByRole('button')).toHaveCount(1)
    await expect(host.getByRole('button', { name: 'Leave' })).toBeVisible()
    await expect(tv.getByRole('button', { name: 'Leave' })).toBeVisible()
    const disconnectedPlayer = players.find(
      (player) => player.name !== traitors[0].name,
    )
    await disconnectedPlayer.page.close()
    await expect(
      host.locator('.status-card').filter({ hasText: disconnectedPlayer.name }),
    ).toContainText('Disconnected', { timeout: 45_000 })
  } finally {
    const cleanup =
      roomCode && tvToken
        ? createClient(url, key)
            .rpc('game_close', {
              code_input: roomCode,
              token_input: tvToken,
            })
            .then(({ error }) => {
              if (error) throw error
            })
        : Promise.resolve()
    await Promise.all([cleanup, context?.close()])
  }
})
