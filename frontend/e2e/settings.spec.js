import { test, expect, openApp } from './fixtures'

async function openSettings(page) {
  await openApp(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()
}

test('settings shows its sections and the nav leaves it', async ({ page }) => {
  await openSettings(page)
  for (const h of ['Feedback', 'Export', 'Account']) {
    await expect(page.getByRole('heading', { name: h })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Account' })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: /^Albums/ })).toBeVisible()
})

test('export reports a failure instead of breaking (export is off in the demo)', async ({ page, errors }) => {
  await openSettings(page)
  await page.getByRole('button', { name: 'Download Export' }).click()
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
