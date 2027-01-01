// Back returns to the screen you came from, scrolled as it was (#336).
import { test, expect, openLibrary, albumRow } from './fixtures'

const albumPage = page => page.getByTestId('album-page')
const groupPage = page => page.getByTestId('group-page')
// The topmost page's Back: an album page sits over the page it came from
// (and comes first in the DOM).
const back = page => page.locator('[data-testid="album-page"], [data-testid="group-page"]').first()
  .getByRole('button', { name: 'Back', exact: true })

test('album -> artist -> album -> label, then Back unwinds each step', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  await albumRow(page, 'Brass Republic').click()
  await expect(albumPage(page).getByRole('heading', { name: 'Brass Republic', level: 2 })).toBeVisible()

  await albumPage(page).getByRole('button', { name: 'Kwame Asante Big Band' }).click()
  await expect(groupPage(page).getByRole('heading', { name: 'Kwame Asante Big Band', level: 2 })).toBeVisible()
  await groupPage(page).getByText('Swing Kumasi', { exact: true }).click()
  await expect(albumPage(page).getByRole('heading', { name: 'Swing Kumasi', level: 2 })).toBeVisible()
  await expect(back(page)).toContainText('Artist')
  await albumPage(page).getByRole('button', { name: 'Blue Lantern' }).click()
  await expect(page.getByRole('tablist', { name: 'Show albums' })).toBeVisible()
  await expect(back(page)).toContainText('Album')

  await back(page).click()
  await expect(albumPage(page).getByRole('heading', { name: 'Swing Kumasi', level: 2 })).toBeVisible()
  await back(page).click()
  await expect(albumPage(page)).toHaveCount(0)
  await expect(page.getByRole('tablist', { name: 'Show albums' })).toBeVisible()
  // The browser's back button does the same.
  await page.goBack()
  await expect(albumPage(page).getByRole('heading', { name: 'Brass Republic', level: 2 })).toBeVisible()
  await back(page).click()
  await expect(albumPage(page)).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Search…' })).toHaveValue('Brass Republic')
})

test('a page comes back scrolled where it was left', async ({ page }) => {
  // Short enough that the label's albums scroll.
  await page.setViewportSize({ width: 1280, height: 560 })
  await openLibrary(page)
  await page.getByRole('tab', { name: 'Labels' }).click()
  await page.getByTestId('label-row-Blue Lantern').click()
  await expect(page.getByRole('tablist', { name: 'Show albums' })).toBeVisible()

  const albums = groupPage(page).locator('[data-nav-scroll="group-albums"]')
  await albums.evaluate(el => { el.scrollTop = el.scrollHeight })
  const scrolled = await albums.evaluate(el => el.scrollTop)
  expect(scrolled).toBeGreaterThan(50)

  // The oldest album, at the bottom (newest first), so the click doesn't scroll.
  await groupPage(page).getByText('Ascension Tones', { exact: true }).click()
  await expect(albumPage(page)).toBeVisible()
  await albumPage(page).getByRole('button', { name: 'Pharaoh Lumen' }).click()
  await expect(page.getByRole('tablist', { name: 'Show albums' })).toBeVisible()

  await back(page).click()
  await expect(albumPage(page).getByRole('heading', { name: 'Ascension Tones', level: 2 })).toBeVisible()
  await back(page).click()
  await expect(albumPage(page)).toHaveCount(0)
  await expect(page.getByRole('tablist', { name: 'Show albums' })).toBeVisible()
  await expect.poll(() => groupPage(page).locator('[data-nav-scroll="group-albums"]').evaluate(el => el.scrollTop)).toBe(scrolled)
})

test('switching tabs drops the trail', async ({ page }) => {
  await openLibrary(page)
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  await albumRow(page, 'Brass Republic').click()
  await albumPage(page).getByRole('button', { name: 'Kwame Asante Big Band' }).click()
  await expect(page.getByRole('tablist', { name: 'Show albums' })).toBeVisible()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Albums', selected: true })).toBeVisible()
  await expect(groupPage(page)).toHaveCount(0)
})
