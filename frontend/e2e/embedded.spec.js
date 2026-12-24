import { test, expect } from './fixtures'

// The app shown inside another page (the app map's desktop frame, any
// embed): scrolling over a part of Home that doesn't scroll itself (a column
// heading, the side rail, the player) must not scroll the page around it, or
// the whole app slides up and stays there (#377).
test('scrolling over a Home heading inside an embed leaves the page around it still', async ({ page, baseURL }) => {
  await page.route(`${baseURL}/embed-host.html`, route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><body style="margin:0">
      <iframe src="${baseURL}/" style="display:block;width:1200px;height:700px;border:0"></iframe>
      <div style="height:2000px"></div></body>`,
  }))
  await page.goto('/embed-host.html')
  const app = page.frameLocator('iframe')
  const heading = app.getByText('Recently Played', { exact: true })
  await expect(heading).toBeVisible()
  await expect(app.locator('[data-testid^="album-item-"]').first()).toBeVisible()

  const box = await heading.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, 200)
    await page.waitForTimeout(50)
  }
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})
