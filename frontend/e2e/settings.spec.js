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
  await expect(page.getByRole('button', { name: 'Send feedback' })).toBeVisible()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Export library' })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Albums' })).toBeVisible()
})

test('send feedback opens a sheet and sends the message (#512)', async ({ page }) => {
  await openSettings(page)
  await page.getByRole('button', { name: 'Send feedback' }).click()
  await page.getByRole('textbox', { name: 'Message' }).fill('The tour skipped a step')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(page.getByText('Sent. Thanks.')).toBeVisible()
})

test('export opens a sheet that says what it holds, then downloads the JSON file (#442)', async ({ page }) => {
  await openSettings(page)
  await page.getByRole('button', { name: /Export library/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Export library' })
  await expect(dialog).toContainText(/\d+ albums/)
  await expect(dialog).toContainText('JSON')
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: /^(Download|Save)$/ }).click()
  expect((await download).suggestedFilename()).toMatch(/^bummer-library-\d{4}-\d{2}-\d{2}\.json$/)
  await expect(dialog).toHaveCount(0)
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
