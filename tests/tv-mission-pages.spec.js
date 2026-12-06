import { test, expect } from '@playwright/test'
import { gameState, inSeconds, mockGame } from './support/game-mocks.js'
import {
  MISSION_PAGES,
  expectMissionPage,
  expectMissionTitle,
  goToMissionPage,
} from './support/tv-mission-pages.js'

test.use({ serviceWorkers: 'block' })

const MISSION_TITLES = [
  'The Portrait Grid',
  'The House Ledger',
  'The Coded Letter',
  'The Courtyard Toss',
]

function timerSeconds(label) {
  const match = /(\d+):(\d+)$/.exec(label || '')
  if (!match) throw new Error(`Timer label has no clock: ${label}`)
  return Number(match[1]) * 60 + Number(match[2])
}

function isSharedMutation(request) {
  return ['game2_control', 'game2_command', 'game2_player_skip'].includes(
    request.method,
  )
}

test('a mission opens Setup and shows one exact page at a time', async ({
  page,
}) => {
  const state = gameState('mission', {
    missionNumber: 1,
    phaseEndsAt: inSeconds(300),
  })
  await mockGame(page, 'tv', state)

  await expectMissionTitle(page, 1, 'The Portrait Grid')
  await expectMissionPage(page, 'Setup')
  const previous = page.getByRole('button', {
    name: 'Previous mission page',
    exact: true,
  })
  const next = page.getByRole('button', {
    name: 'Next mission page',
    exact: true,
  })
  await expect(previous).toBeDisabled()
  await expect(next).toBeEnabled()

  for (const [index, title] of MISSION_PAGES.entries()) {
    if (index > 0) await next.click()
    await expectMissionPage(page, title)
    await expectMissionTitle(page, 1, 'The Portrait Grid')
    for (const other of MISSION_PAGES) {
      if (other === title) continue
      await expect(
        page.getByRole('heading', { name: other, exact: true }),
      ).toHaveCount(0)
    }
  }

  await expect(next).toBeDisabled()
  await expect(previous).toBeEnabled()
  await previous.click()
  await expectMissionPage(page, 'Timing')
  await expect(page.getByText(/Mission live|Mission complete|cycle position/i)).toHaveCount(
    0,
  )
})

test('the page arrows work from the keyboard', async ({ page }) => {
  const state = gameState('mission', {
    missionNumber: 1,
    phaseEndsAt: inSeconds(300),
  })
  await mockGame(page, 'tv', state)
  await expectMissionPage(page, 'Setup')

  const next = page.getByRole('button', {
    name: 'Next mission page',
    exact: true,
  })
  await next.focus()
  await expect(next).toBeFocused()
  await page.keyboard.press('Enter')
  await expectMissionPage(page, 'How to play')

  const previous = page.getByRole('button', {
    name: 'Previous mission page',
    exact: true,
  })
  await previous.focus()
  await expect(previous).toBeFocused()
  await page.keyboard.press('Space')
  await expectMissionPage(page, 'Setup')
})

test('every new mission starts on Setup and keeps its own identity', async ({
  page,
}) => {
  const state = gameState('mission', {
    missionNumber: 1,
    phaseEndsAt: inSeconds(300),
  })
  await mockGame(page, 'tv', state)

  for (let number = 1; number <= 5; number += 1) {
    const title = MISSION_TITLES[(number - 1) % MISSION_TITLES.length]
    if (number > 1) {
      await goToMissionPage(page, 'Scoring')
      state.missionNumber = number
    }
    await expectMissionTitle(page, number, title)
    await expectMissionPage(page, 'Setup')
  }
})

test('page changes leave shared state alone and keep the local clock running', async ({
  page,
}) => {
  await page.clock.install()
  const state = gameState('mission', {
    missionNumber: 1,
    phaseEndsAt: inSeconds(300),
  })
  const requests = []
  await mockGame(page, 'tv', state, {
    onRequest: (method, body) => requests.push({ method, body }),
  })

  await goToMissionPage(page, 'Challenge')
  await page.getByRole('button', { name: /Start study/i }).click()
  const study = page.getByRole('timer', { name: /Study time/ })
  await expect(study).toBeVisible()
  await page.clock.fastForward(5_000)
  const studyBefore = timerSeconds(await study.getAttribute('aria-label'))
  expect(studyBefore).toBeLessThan(25)
  expect(studyBefore).toBeGreaterThan(0)

  const sharedBefore = requests.filter(isSharedMutation)
  await goToMissionPage(page, 'Setup')
  await expectMissionPage(page, 'Setup')
  await goToMissionPage(page, 'Challenge')
  await expect(study).toBeVisible()
  const studyAfter = timerSeconds(await study.getAttribute('aria-label'))
  expect(studyAfter).toBeLessThanOrEqual(studyBefore)
  expect(studyAfter).toBeGreaterThan(0)
  expect(requests.filter(isSharedMutation)).toHaveLength(sharedBefore.length)
  expect(state.phase).toBe('mission')
  expect(state.version).toBe(1)

  await page.clock.fastForward(20_000)
  const build = page.getByRole('timer', { name: /Build time/ })
  await expect(build).toBeVisible()
  await page.clock.fastForward(4_000)
  const buildBefore = timerSeconds(await build.getAttribute('aria-label'))
  expect(buildBefore).toBeLessThan(90)

  await goToMissionPage(page, 'Setup')
  await goToMissionPage(page, 'Challenge')
  await expect(build).toBeVisible()
  const buildAfter = timerSeconds(await build.getAttribute('aria-label'))
  expect(buildAfter).toBeLessThanOrEqual(buildBefore)
  expect(buildAfter).toBeGreaterThan(0)
  expect(requests.filter(isSharedMutation)).toHaveLength(sharedBefore.length)
})

test('mission_complete opens Challenge with the solution at once', async ({
  page,
}) => {
  const state = gameState('mission', {
    missionNumber: 1,
    phaseEndsAt: inSeconds(300),
  })
  await mockGame(page, 'tv', state)
  await expectMissionPage(page, 'Setup')

  state.phase = 'mission_complete'
  state.phaseEndsAt = inSeconds(30)
  await expectMissionPage(page, 'Challenge')
  await expect(
    page.getByRole('img', { name: /Four by four colour pattern/ }),
  ).toBeVisible({ timeout: 10_000 })
})
