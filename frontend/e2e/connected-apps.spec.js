import { test, expect, openApp, openDemoSettings } from './fixtures'

// Connected apps (#453): the demo has a connected Claude with real changes.

test('Settings → Connected apps lists the app and undoes its change', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Connected apps' }).click()
  const dialog = page.getByRole('dialog', { name: 'Connected apps' })
  await expect(dialog.getByTestId('mcp-server-url')).toHaveText(/\/api\/mcp$/)
  await expect(dialog.getByTestId('connected-app')).toContainText('Claude')
  const tagged = dialog.getByTestId('ai-change').filter({ hasText: /^Tagged 3 albums/ })
  await tagged.getByRole('button', { name: /^Undo:/ }).click()
  await expect(tagged).toContainText('Undone')
  // Undone survives a reload.
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Connected apps' }).click()
  await expect(page.getByTestId('ai-change').filter({ hasText: /^Tagged 3 albums/ })).toContainText('Undone')
})

test('Disconnect removes the app', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Connected apps' }).click()
  await page.getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByText('No apps connected')).toBeVisible()
})

test('the consent screen allows an app', async ({ page }) => {
  await openApp(page)
  const demo = await openDemoSettings(page)
  await demo.getByRole('button', { name: 'Connect an app' }).click()
  await expect(page.getByRole('heading', { name: 'Connect Claude' })).toBeVisible()
  await expect(page.getByTestId('consent-host')).toHaveText('claude.ai')
  await page.getByRole('button', { name: 'Allow' }).click()
  await expect(page.getByRole('heading', { name: 'Claude connected' })).toBeVisible()
  await page.getByRole('link', { name: 'Open Bummer' }).click()
  await expect(page.getByRole('button', { name: 'Home', exact: true })).toBeVisible()
})
