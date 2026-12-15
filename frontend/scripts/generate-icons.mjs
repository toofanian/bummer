// Generates the placeholder per-environment app icons (issue #15) into
// public/icons/<env>/. Re-run after changing a variant:
//
//   node frontend/scripts/generate-icons.mjs
//
// Uses the Playwright Chromium from devDependencies to rasterise an SVG
// (needs network for the IBM Plex Mono and Noto Color Emoji web fonts).
// The mark is the app's 🐣 emoji. Replace with the real logo once it exists.
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const outRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons')

// production: the app's own monochrome look.
// beta (staging, the rc branch): red with a "BETA" badge. preview: blue with a "PR" badge.
const VARIANTS = {
  production: { bg: '#111111', fg: '#e8e8e8', badge: null },
  beta: { bg: '#dc2626', fg: '#ffffff', badge: 'BETA' },
  preview: { bg: '#2563eb', fg: '#ffffff', badge: 'PR' },
}

// [file, pixel size, scale of the mark: maskable icons keep it inside the 80% safe zone]
const OUTPUTS = [
  ['favicon-32.png', 32, 1],
  ['apple-touch-icon.png', 180, 1],
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.78],
]

function svg({ bg, fg, badge }, scale, size) {
  // The badge is unreadable at favicon size; the colour does the work there.
  const showBadge = badge && size >= 64
  const markY = showBadge ? 62 : 72
  const markSize = showBadge ? 58 : 70
  const badgeEl = showBadge
    ? `<text x="50" y="88" text-anchor="middle" font-size="20" font-weight="700" letter-spacing="2" fill="${fg}">${badge}</text>`
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">
  <rect width="100" height="100" fill="${bg}"/>
  <g transform="translate(50 50) scale(${scale}) translate(-50 -50)" font-family="'IBM Plex Mono', monospace">
    <text x="50" y="${markY}" text-anchor="middle" font-size="${markSize}" font-family="'Noto Color Emoji'">🐣</text>
    ${badgeEl}
  </g>
</svg>`
}

// CHROMIUM_PATH: use an existing Chromium instead of Playwright's download.
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, proxy })
const page = await browser.newPage()
for (const [env, variant] of Object.entries(VARIANTS)) {
  mkdirSync(resolve(outRoot, env), { recursive: true })
  for (const [file, size, scale] of OUTPUTS) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(
      `<html><head><link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@700&family=Noto+Color+Emoji&display=block" rel="stylesheet">
      <style>html,body{margin:0;padding:0}svg{display:block}</style></head>
      <body>${svg(variant, scale, size)}</body></html>`,
      { waitUntil: 'networkidle' },
    )
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: resolve(outRoot, env, file), omitBackground: false })
  }
}
await browser.close()
console.log(`Wrote icons to ${outRoot}`)
