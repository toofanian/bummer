// What re-renders when (#317). The tab screens stay mounted (#295), so a
// change that only concerns the playback bar, the now-playing pane or a
// picker must not re-render Home, the Library, Digest and Settings.
import { renders } from './test/installRenderCounter'
import { configure, render, screen, act, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'

const demo = vi.hoisted(() => ({ backend: null }))
vi.mock('./supabaseClient', async () => {
  const { createDemoBackend } = await import('./demo/backend')
  const { createDemoSupabase } = await import('./demo/install')
  demo.backend = createDemoBackend({ storage: null })
  return { default: createDemoSupabase({ backend: demo.backend, reload: () => {} }) }
})

import { installDemoFetch } from './test/demoHarness'
import App from './App'

vi.setConfig({ testTimeout: 30_000 })
configure({ asyncUtilTimeout: 5000 })

const SCREENS = ['HomePage', 'LibraryView', 'DigestView', 'SettingsPage']
let harness
let counter

beforeEach(async () => {
  counter = renders
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.clear()
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  vi.restoreAllMocks()
  localStorage.clear()
})

const settle = () => act(() => new Promise(r => setTimeout(r, 300)))

// Open every tab once, so all four screens are mounted, and end on Library.
async function mountEveryTab(user) {
  // Role queries over the whole page are slow with all four screens mounted
  // (several seconds each on CI, near the timeouts), so the tab buttons are
  // looked up in the side rail only.
  const rail = await screen.findByRole('navigation', { name: 'Main' })
  for (const name of ['Library', 'Digest', 'Settings', 'Home', 'Library']) {
    await user.click(within(rail).getByRole('button', { name }))
    await settle()
  }
  await screen.findByRole('tab', { name: 'Albums' })
  // Wait out background loads (Home's refresh, artist photos): until a quiet
  // stretch with no renders at all.
  for (let i = 0; i < 10; i++) {
    counter.start()
    await settle()
    counter.stop()
    if (counter.total() === 0) return
  }
  throw new Error('the app never went quiet')
}

async function rendersDuring(fn) {
  counter.start()
  await fn()
  await settle()
  counter.stop()
  return Object.fromEntries(SCREENS.map(s => [s, counter.count(s)]))
}

const none = Object.fromEntries(SCREENS.map(s => [s, 0]))

describe('re-renders (desktop)', () => {
  it('opening and closing the now-playing pane leaves the screens alone', async () => {
    const user = userEvent.setup()
    render(<App />)
    await mountEveryTab(user)
    expect(await rendersDuring(() => user.click(screen.getByRole('button', { name: 'Now playing' })))).toEqual(none)
    // (The counter does see renders: the playback bar shows the pane's state.)
    expect(counter.count('PlaybackBar')).toBeGreaterThan(0)
    expect(await rendersDuring(() => user.click(screen.getByRole('button', { name: 'Now playing' })))).toEqual(none)
  })

  it('opening the device picker leaves the screens alone', async () => {
    const user = userEvent.setup()
    render(<App />)
    await mountEveryTab(user)
    expect(await rendersDuring(() => user.click(screen.getByRole('button', { name: 'Select playback device' })))).toEqual(none)
  })

  it('a playback poll that only moves the progress re-renders nothing', async () => {
    const user = userEvent.setup()
    render(<App />)
    await mountEveryTab(user)
    counter.start()
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await settle()
    counter.stop()
    expect(harness.callsTo('GET', '/playback/state').length).toBeGreaterThan(1)
    expect(counter.count('App')).toBe(0)

    // A new track is news.
    counter.start()
    await user.click(screen.getByRole('button', { name: 'Next track' }))
    await act(() => new Promise(r => setTimeout(r, 1000)))
    counter.stop()
    expect(counter.count('App')).toBeGreaterThan(0)
  })
})
