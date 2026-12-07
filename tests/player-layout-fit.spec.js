import { test, expect } from '@playwright/test'
import { gameState, inSeconds, mockGame } from './support/game-mocks.js'

/*
 * The phone is held upright or sideways, never scrolled inside. Each player
 * state must fit the viewport with its controls on screen.
 */

test.use({ serviceWorkers: 'block' })

const SIZES = [
  { width: 390, height: 844, minTarget: 44 },
  { width: 360, height: 740, minTarget: 44 },
  { width: 320, height: 568, minTarget: 40 },
  { width: 844, height: 390, minTarget: 40 },
]

const LONG_NAME = 'Maximilian Montgomery II'

const SELF_ID = 'p0'

function roster(count, nameFor) {
  return Array.from({ length: count }, (_, index) => ({
    id: `p${index}`,
    name: nameFor(index),
    status: 'alive',
    connected: true,
  }))
}

function selfFor(name = 'Charlie', role = 'traitor') {
  return { id: SELF_ID, name, status: 'alive', role }
}

function playerState(phase, overrides = {}) {
  return gameState(phase, {
    players: roster(16, (index) => `Player ${index + 1}`),
    self: selfFor(),
    fellowTraitors: [],
    canSkipTimer: ['mission', 'discussion'].includes(phase),
    ...overrides,
  })
}

async function openPlayer(page, state, options) {
  await mockGame(page, 'player', state, options)
  await expect(page.locator('.pv-screen')).toBeVisible()
}

async function expectFits(page, label) {
  const result = await page.evaluate(() => {
    const root = document.documentElement
    const scrollers = [...document.querySelectorAll('.pv-screen, .pv-screen *')]
      .filter((element) => {
        const style = getComputedStyle(element)
        return (
          ['auto', 'scroll'].includes(style.overflowY) ||
          ['auto', 'scroll'].includes(style.overflowX)
        )
      })
      .map((element) => String(element.className))
    return {
      width: root.scrollWidth,
      height: root.scrollHeight,
      viewWidth: root.clientWidth,
      viewHeight: root.clientHeight,
      scrollers,
    }
  })
  expect(result.width, `${label}: horizontal overflow`).toBeLessThanOrEqual(
    result.viewWidth + 1,
  )
  expect(result.height, `${label}: vertical overflow`).toBeLessThanOrEqual(
    result.viewHeight + 1,
  )
  expect(result.scrollers, `${label}: scroll containers`).toEqual([])
}

async function expectControlVisible(page, name, label) {
  const control = page.getByRole('button', { name, exact: true }).first()
  await expect(control, `${label}: ${name}`).toBeVisible()
  const box = await control.boundingBox()
  const viewport = page.viewportSize()
  expect(box, `${label}: ${name} box`).not.toBeNull()
  expect(box.y, `${label}: ${name} top`).toBeGreaterThanOrEqual(-1)
  expect(box.x, `${label}: ${name} left`).toBeGreaterThanOrEqual(-1)
  expect(box.y + box.height, `${label}: ${name} bottom`).toBeLessThanOrEqual(
    viewport.height + 1,
  )
  expect(box.x + box.width, `${label}: ${name} right`).toBeLessThanOrEqual(
    viewport.width + 1,
  )
}

async function expectTouchTargets(page, minimum, label) {
  const heights = await page
    .locator('.pv-screen button')
    .evaluateAll((buttons) => buttons.map((button) => button.offsetHeight))
  expect(heights.length).toBeGreaterThan(0)
  for (const height of heights) expect(height, `${label}: button height`).toBeGreaterThanOrEqual(minimum)
}

const READY = {
  label: 'ready with role reveal',
  state: playerState('ready', {
    fellowTraitors: ['Player 2'],
    self: selfFor(LONG_NAME),
  }),
  async prepare(page) {
    await page.getByRole('button', { name: 'Show my role' }).click()
    await expect(page.getByText('Your role: Traitor')).toBeVisible()
    await expect(page.getByText(/Other traitors: Player 2/)).toBeVisible()
  },
  controls: ['Hide my role', 'Leave'],
}

const PRIVATE_PROMPT = {
  label: 'private prompt',
  state: playerState('banishment', {
    isSelected: true,
    selectedPlayer: 'Charlie',
  }),
  controls: ['Reveal my role', 'Leave'],
}

const MISSION = {
  label: 'mission timer',
  state: playerState('mission', {
    phaseEndsAt: inSeconds(240),
    missionNumber: 1,
  }),
  controls: ['Skip timer', 'Leave'],
}

const DISCUSSION = {
  label: 'discussion timer',
  state: playerState('discussion', {
    phaseEndsAt: inSeconds(240),
    canSkipTimer: true,
  }),
  controls: ['Skip timer', 'Leave'],
}

const DEFENSE = {
  label: 'defense',
  state: playerState('defense', {
    defender: 'Player 2',
    phaseEndsAt: inSeconds(240),
  }),
  controls: ['Leave'],
}

const VOTE = {
  label: 'vote with 15 targets',
  state: playerState('vote'),
  controls: ['Previous', 'Next', 'Leave'],
  async prepare(page) {
    await expect(page.locator('.pv-target')).toHaveCount(8)
    await expect(page.getByText('1-8 of 15')).toBeVisible()
  },
}

const REVOTE = {
  label: 'revote',
  state: playerState('revote', {
    candidates: roster(3, (index) => `Player ${index + 2}`),
  }),
  async prepare(page) {
    await expect(page.locator('.pv-target')).toHaveCount(2)
    await expect(page.getByText(/of \d+$/)).toHaveCount(0)
  },
  controls: ['Player 2', 'Leave'],
}

const NIGHT_LOCK = {
  label: 'traitor night with lock',
  state: playerState('night', {
    eligible: 2,
    fellowTraitors: ['Player 2'],
    nightChoices: [
      { name: 'Player 2', targetId: 'p3', targetName: 'Player 4', locked: false },
      { name: 'Charlie', targetId: 'p3', targetName: 'Player 4', locked: false },
    ],
  }),
  async prepare(page) {
    await expect(page.getByText('Player 2: Player 4')).toBeVisible()
    const lock = page.getByRole('button', { name: 'Lock in', exact: true })
    await expect(lock).toBeEnabled()
  },
  controls: ['Lock in', 'Leave'],
}

const LONG_NAMES = {
  label: 'long 24-character names',
  state: playerState('vote', {
    players: roster(16, () => LONG_NAME),
    self: selfFor(LONG_NAME),
  }),
  async prepare(page) {
    const first = page.locator('.pv-target-name').first()
    await expect(first).toHaveText(LONG_NAME)
    const wrapped = await first.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      textOverflow: getComputedStyle(element).textOverflow,
    }))
    expect(wrapped.scrollWidth).toBeLessThanOrEqual(wrapped.clientWidth + 1)
    expect(wrapped.textOverflow).not.toBe('ellipsis')
    await expect(page.getByRole('heading', { name: LONG_NAME })).toBeVisible()
  },
  controls: ['Leave'],
}

const ERROR_ALERT = {
  label: 'connection error alert',
  async setup(page) {
    let pollingError = ''
    await mockGame(
      page,
      'player',
      playerState('mission', { phaseEndsAt: inSeconds(240) }),
      { stateError: () => pollingError },
    )
    await expect(page.locator('.pv-screen')).toBeVisible()
    pollingError =
      'The game server could not be reached. Check the connection and try again.'
    await expect(page.getByRole('alert')).toContainText('could not be reached', {
      timeout: 10_000,
    })
  },
  controls: ['Try again', 'Leave'],
}

const ACTION_ERROR = {
  label: 'vote error alert',
  state: playerState('vote'),
  async prepare(page) {
    await page.route('**/rest/v1/rpc/game2_vote', (route) =>
      route.fulfill({
        status: 400,
        json: {
          message:
            'This vote could not be saved because the round already moved on. Wait for the TV.',
          code: 'P0001',
        },
      }),
    )
    await page.locator('.pv-target').first().click()
    await expect(page.getByRole('alert')).toContainText('could not be saved')
  },
  controls: ['Leave'],
}

const STATES = [
  READY,
  PRIVATE_PROMPT,
  MISSION,
  DISCUSSION,
  DEFENSE,
  VOTE,
  REVOTE,
  NIGHT_LOCK,
  LONG_NAMES,
  ERROR_ALERT,
  ACTION_ERROR,
]

for (const size of SIZES) {
  const label = `${size.width}x${size.height}`

  test(`the player join form fits ${label}`, async ({ page }) => {
    await page.setViewportSize(size)
    await mockGame(page, 'player', gameState('lobby'), { join: false })
    await page.getByRole('button', { name: 'Player', exact: true }).click()
    await expect(page.getByLabel('Room code')).toBeVisible()
    await expect(page.getByLabel('Your name')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Join game' })).toBeVisible()
    await expectFits(page, 'join form')
  })

  for (const state of STATES) {
    test(`${state.label} fits ${label}`, async ({ page }) => {
      await page.setViewportSize(size)
      if (state.setup) await state.setup(page)
      else await openPlayer(page, state.state, state.options)
      if (state.prepare) await state.prepare(page)
      await expectFits(page, state.label)
      for (const control of state.controls ?? []) {
        await expectControlVisible(page, control, state.label)
      }
    })
  }

  test(`every player control is reachable at ${label}`, async ({ page }) => {
    await page.setViewportSize(size)
    await openPlayer(page, VOTE.state)
    await expect(page.locator('.pv-target')).toHaveCount(8)
    await expectTouchTargets(page, size.minTarget, label)
  })
}

test('a long ballot pages through every target and resets when the phase changes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const state = playerState('vote')
  await openPlayer(page, state)

  await expect(page.locator('.pv-target')).toHaveCount(8)
  await expect(page.getByText('1-8 of 15')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Previous' })).toHaveAttribute(
    'aria-disabled',
    'true',
  )

  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('9-15 of 15')).toBeVisible()
  await expect(page.locator('.pv-target')).toHaveCount(7)
  await expect(page.getByRole('button', { name: 'Next' })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  await expect(page.getByRole('button', { name: 'Player 16' })).toBeVisible()
  await expectFits(page, 'second target page')

  state.phase = 'defense'
  state.phaseEndsAt = inSeconds(120)
  await expect(page.getByText(/Listen to the tied players/)).toBeVisible({
    timeout: 10_000,
  })
  state.phase = 'vote'
  state.phaseEndsAt = null
  await expect(page.getByText('1-8 of 15')).toBeVisible({ timeout: 10_000 })
})

test('the ballot pager works from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPlayer(page, VOTE.state)
  const next = page.getByRole('button', { name: 'Next' })
  await next.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('9-15 of 15')).toBeVisible()
  await expect(next).toBeFocused()
  await expect(next).toHaveAttribute('aria-disabled', 'true')
  const previous = page.getByRole('button', { name: 'Previous' })
  await previous.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('1-8 of 15')).toBeVisible()
  await expect(previous).toBeFocused()
  await expect(previous).toHaveAttribute('aria-disabled', 'true')
})

test('the player surfaces use the dark background and pastel controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPlayer(page, VOTE.state)
  const screen = await page
    .locator('.pv-screen')
    .evaluate((element) => getComputedStyle(element).backgroundColor)
  expect(screen).toBe('rgb(21, 24, 32)')

  const nextColor = await page
    .getByRole('button', { name: 'Next' })
    .evaluate((element) => getComputedStyle(element).backgroundColor)
  expect(nextColor).toBe('rgb(195, 160, 250)')

  const token = await page
    .locator('.pv-target .player-token')
    .first()
    .evaluate((element) => {
      const style = getComputedStyle(element)
      return { color: style.color, background: style.backgroundColor }
    })
  expect(token.color).toBe('rgb(21, 24, 32)')
  expect(token.background).not.toBe('rgba(0, 0, 0, 0)')

  const tokenColors = await page
    .locator('.pv-target .player-token')
    .evaluateAll((tokens) =>
      tokens.map((element) => getComputedStyle(element).backgroundColor),
    )
  expect(new Set(tokenColors).size).toBeGreaterThan(1)
})
