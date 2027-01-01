// Phone: the album page pins a compact header once the big one scrolls away (#406).
// Runs in the "mobile" project (file name matches /mobile\.spec/).
import { test, expect, openApp } from './fixtures'

test('scrolling the album page pins a compact header with Play', async ({ page }) => {
  await openApp(page)
  const tabBar = page.getByRole('navigation').filter({ has: page.getByRole('button', { name: 'Digest' }) })
  await tabBar.getByRole('button', { name: 'Library' }).tap()
  await page.getByRole('button', { name: 'Search' }).tap()
  await page.getByRole('textbox', { name: 'Search…' }).fill('Ashfall')
  await page.locator('[data-testid^="library-row-"]').filter({ hasText: 'Ashfall' }).first()
    .getByText('Ashfall', { exact: true }).tap()

  const compact = page.getByTestId('album-compact-header')
  await expect(compact).toHaveAttribute('aria-hidden', 'true')

  // A long album, with its tracks loaded, so the page is tall enough to scroll
  // the header away (the condensed page #498 left a short one too short).
  await expect(page.getByTestId('album-page-tracks').locator('li').first()).toBeVisible()
  const pane = page.getByTestId('album-page-scroll')
  await pane.evaluate(el => el.scrollTo(0, 600))
  await expect(compact).not.toHaveAttribute('aria-hidden')
  await expect(compact.getByText('Ashfall')).toBeVisible()
  await expect(compact.getByRole('button', { name: 'Play' })).toBeVisible()

  await pane.evaluate(el => el.scrollTo(0, 0))
  await expect(compact).toHaveAttribute('aria-hidden', 'true')
})
