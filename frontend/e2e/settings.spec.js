import { test, expect, openApp } from './fixtures'

async function openSettings(page) {
  await openApp(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('settings-header')).toBeVisible()
}

test('settings shows its header and rows, and the nav leaves it', async ({ page }) => {
  await openSettings(page)
  const header = page.getByTestId('settings-header')
  await expect(header.getByText('Albums')).toBeVisible()
  await expect(header.locator('img').first()).toBeVisible()
  for (const row of ['Export library', 'Take the tour', 'Log out']) {
    await expect(page.getByRole('button', { name: row })).toBeVisible()
  }
  await expect(page.getByRole('link', { name: 'Send feedback' })).toBeVisible()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Export library' })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Albums' })).toBeVisible()
})

test('export reports a failure instead of breaking (export is off in the demo)', async ({ page, errors }) => {
  await openSettings(page)
  await page.getByRole('button', { name: /Export library/ }).click()
  await expect(page.getByText('Export failed.')).toBeVisible()
  errors.length = 0 // the failed request logs a 501
})

test('delete account needs DELETE typed before it is enabled', async ({ page }) => {
  await openSettings(page)
  await page.getByRole('button', { name: 'Delete account' }).click()
  await expect(page.getByRole('heading', { name: 'Delete account?' })).toBeVisible()
  const confirm = page.getByRole('button', { name: 'Permanently delete' })
  await expect(confirm).toBeDisabled()
  await page.getByPlaceholder('DELETE').fill('delete')
  await expect(confirm).toBeDisabled()
  await page.getByPlaceholder('DELETE').fill('DELETE')
  await expect(confirm).toBeEnabled()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('heading', { name: 'Delete account?' })).toHaveCount(0)
})
