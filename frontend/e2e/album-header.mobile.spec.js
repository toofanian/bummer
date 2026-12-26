// Phone: the album page pins a compact header once the big one scrolls away (#406).
// Runs in the "mobile" project (file name matches /mobile\.spec/).
import { test, expect, openApp } from './fixtures'

test('scrolling the album page pins a compact header with Play', async ({ page }) => {
  await openApp(page)
  const tabBar = page.getByRole('navigation').filter({ has: page.getByRole('button', { name: 'Digest' }) })
  await tabBar.getByRole('button', { name: 'Library' }).tap()
  await page.getByRole('button', { name: 'Search' }).tap()
  await page.getByRole('textbox', { name: 'Search…' }).fill('Brass Republic')
  await page.locator('[data-testid^="library-row-"]').filter({ hasText: 'Brass Republic' }).first()
    .getByText('Brass Republic', { exact: true }).tap()

  const compact = page.getByTestId('album-compact-header')
  await expect(compact).toHaveAttribute('aria-hidden', 'true')

  const pane = page.getByTestId('album-page-scroll')
  await pane.evaluate(el => el.scrollTo(0, 600))
  await expect(compact).not.toHaveAttribute('aria-hidden')
  await expect(compact.getByText('Brass Republic')).toBeVisible()
  await expect(compact.getByRole('button', { name: 'Play' })).toBeVisible()

  await pane.evaluate(el => el.scrollTo(0, 0))
  await expect(compact).toHaveAttribute('aria-hidden', 'true')
})
