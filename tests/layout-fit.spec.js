import { test, expect } from '@playwright/test'
import { gameState, inSeconds, mockGame } from './support/game-mocks.js'
import { MISSION_PAGES } from './support/tv-mission-pages.js'

test.use({ serviceWorkers: 'block' })

const ENTRY_SIZES = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 1024, height: 600 },
  { width: 844, height: 390 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
]

const FORM_SIZES = [
  { width: 1024, height: 600 },
  { width: 844, height: 390 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
]

const TV_SIZES = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 1024, height: 600 },
  { width: 844, height: 390 },
]

const PHASES = [
  { phase: 'ready', heading: 'Roles are assigned' },
  { phase: 'discussion', heading: 'The round table' },
  { phase: 'vote', heading: 'Cast your vote' },
  { phase: 'defense', heading: 'Alexandria Montgomery, defend yourself' },
  { phase: 'revote', heading: 'Vote again' },
  { phase: 'banishment', heading: 'Alexandria Montgomery, please stand' },
  { phase: 'revealed', heading: 'Alexandria Montgomery was a Traitor' },
  { phase: 'night', heading: 'Night has fallen' },
  { phase: 'blindfold', heading: 'Traitors, cover your eyes' },
  { phase: 'morning', heading: 'An empty seat at breakfast' },
  { phase: 'finale', heading: 'The traitors win' },
]

function sixteenPlayers() {
  return Array.from({ length: 16 }, (_, index) => ({
    id: String.fromCharCode(97 + index),
    name: index === 0 ? 'Alexandria Montgomery' : `Player ${index + 1}`,
    status: index === 15 ? 'banished' : 'alive',
    connected: index !== 14,
  }))
}

function phaseState(phase) {
  const timed = ['discussion', 'defense', 'blindfold', 'morning', 'revealed']
  return gameState(phase, {
    players: sixteenPlayers(),
    defender: 'Alexandria Montgomery',
    selectedPlayer: 'Alexandria Montgomery',
    revealedRole: phase === 'revealed' ? 'traitor' : null,
    winner: phase === 'finale' ? 'traitor' : null,
    phaseEndsAt: timed.includes(phase) ? inSeconds(240) : null,
  })
}

async function expectNoDocumentOverflow(page, label) {
  const size = await page.evaluate(() => {
    const root = document.documentElement
    const scrollers = [
      ...document.querySelectorAll('.entry-screen, .entry-screen *, .tv-view, .tv-view *'),
    ]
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
  expect(size.width, `${label}: horizontal overflow`).toBeLessThanOrEqual(
    size.viewWidth + 1,
  )
  expect(size.height, `${label}: vertical overflow`).toBeLessThanOrEqual(
    size.viewHeight + 1,
  )
  expect(size.scrollers, `${label}: scroll containers`).toEqual([])
}

async function expectElementFits(page, selector, label) {
  const size = await page.locator(selector).first().evaluate((element) => ({
    width: element.scrollWidth,
    height: element.scrollHeight,
    clientWidth: element.clientWidth,
    clientHeight: element.clientHeight,
  }))
  expect(size.width, `${label}: horizontal overflow`).toBeLessThanOrEqual(
    size.clientWidth + 1,
  )
  expect(size.height, `${label}: vertical overflow`).toBeLessThanOrEqual(
    size.clientHeight + 1,
  )
}

for (const size of ENTRY_SIZES) {
  test(`entry role choice fits ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    await mockGame(page, 'tv', gameState('lobby'), { join: false })
    await expect(page.getByRole('heading', { name: 'I am...' })).toBeVisible()
    await expectNoDocumentOverflow(page, 'entry role choice')
  })
}

for (const size of FORM_SIZES) {
  test(`TV entry form fits ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size)
    await mockGame(page, 'tv', gameState('lobby'), { join: false })
    await page.getByRole('button', { name: 'TV', exact: true }).click()
    await expect(
      page.getByRole('button', { name: 'Create game' }),
    ).toBeVisible()
    await expectNoDocumentOverflow(page, 'TV entry form')
  })

  test(`player entry form fits ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    await mockGame(page, 'tv', gameState('lobby'), { join: false })
    await page.getByRole('button', { name: 'Player', exact: true }).click()
    await expect(page.getByLabel('Room code')).toBeVisible()
    await expectNoDocumentOverflow(page, 'player entry form')
  })
}

for (const size of TV_SIZES) {
  test(`TV lobby fits 16 players at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    await mockGame(
      page,
      'tv',
      gameState('lobby', { players: sixteenPlayers() }),
    )
    await expect(
      page.getByRole('heading', { name: 'Set up the game' }),
    ).toBeVisible()
    await expect(page.locator('.status-card')).toHaveCount(16)
    const start = page.getByRole('button', { name: 'Start game' })
    await expect(start).toBeVisible()
    const startBox = await start.boundingBox()
    const viewport = page.viewportSize()
    expect(startBox).not.toBeNull()
    expect(startBox.y + startBox.height).toBeLessThanOrEqual(
      viewport.height + 1,
    )
    await expectNoDocumentOverflow(page, 'TV lobby')
    await expectElementFits(page, '.status-list', 'TV player rail')
    await expectElementFits(page, '.status-card', 'TV player card')

    await page.getByRole('button', { name: 'Mission supplies' }).click()
    const supplies = page.getByRole('dialog', { name: 'Mission supplies' })
    await expect(supplies).toBeVisible()
    await expect(page.getByText('The House Ledger key')).toBeVisible()
    await expectElementFits(page, '.tv-supplies', 'mission supplies page')
    await expectElementFits(page, '.tv-supplies-list', 'mission supplies list')
    await expectNoDocumentOverflow(page, 'mission supplies')
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(supplies).not.toBeVisible()
    await page.getByRole('button', { name: 'Mission supplies' }).click()
    await expect(supplies).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(supplies).not.toBeVisible()
  })

  test(`TV mission pages fit at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    await mockGame(
      page,
      'tv',
      gameState('mission', {
        missionNumber: 1,
        phaseEndsAt: inSeconds(300),
      }),
    )
    for (const [index, title] of MISSION_PAGES.entries()) {
      await expect(
        page.getByRole('heading', { name: title, exact: true }),
      ).toBeVisible()
      await expectNoDocumentOverflow(page, `mission page ${title}`)
      await expectElementFits(page, '.tv-mission-page', `mission page ${title}`)
      if (index < MISSION_PAGES.length - 1) {
        await page.getByRole('button', { name: 'Next mission page' }).click()
      }
    }
  })

  test(`TV mission complete fits at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    const state = gameState('mission', {
      missionNumber: 1,
      phaseEndsAt: inSeconds(300),
    })
    await mockGame(page, 'tv', state)
    state.phase = 'mission_complete'
    state.phaseEndsAt = inSeconds(30)
    await expect(
      page.getByRole('heading', { name: 'Challenge', exact: true }),
    ).toBeVisible({ timeout: 10_000 })
    await expectNoDocumentOverflow(page, 'mission complete')
    await expectElementFits(page, '.tv-mission-page', 'mission complete')
  })

  for (const { phase, heading } of PHASES) {
    test(`TV ${phase} fits at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await mockGame(page, 'tv', phaseState(phase))
      await expect(
        page.getByRole('heading', { name: heading, exact: true }),
      ).toBeVisible()
      await expect(page.locator('.status-card')).toHaveCount(16)
      await expectNoDocumentOverflow(page, `TV ${phase}`)
      await expectElementFits(page, '.status-list', `TV ${phase} player rail`)
    })
  }
}
