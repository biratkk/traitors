import { expect } from '@playwright/test'

export const MISSION_PAGES = [
  'Setup',
  'How to play',
  'Scoring',
  'Timing',
  'Challenge',
]

export function missionTitle(number, title) {
  return `Mission ${number} · ${title}`
}

export async function expectMissionTitle(page, number, title) {
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: missionTitle(number, title),
      exact: true,
    }),
  ).toBeVisible({ timeout: 10_000 })
}

export async function expectMissionPage(page, title) {
  await expect(
    page.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible({ timeout: 10_000 })
}

// Move to the last page, then back to the requested page. This does not assume
// which page is open and only uses the two navigation controls.
export async function goToMissionPage(page, title) {
  const index = MISSION_PAGES.indexOf(title)
  if (index < 0) throw new Error(`Unknown mission page: ${title}`)

  const previous = page.getByRole('button', {
    name: 'Previous mission page',
    exact: true,
  })
  const next = page.getByRole('button', {
    name: 'Next mission page',
    exact: true,
  })

  for (let step = 0; step < MISSION_PAGES.length; step += 1) {
    if (!(await next.isEnabled())) break
    await next.click()
  }
  for (let step = MISSION_PAGES.length - 1; step > index; step -= 1) {
    await previous.click()
  }
  await expectMissionPage(page, title)
}
