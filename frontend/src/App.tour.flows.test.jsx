// First-time walkthrough (#355), end to end through the real App and the demo
// backend: it shows once after the Spotify setup wizard, walks the real tabs,
// can be skipped, and opens again from Settings.
import { configure, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import { installDemoFetch } from './test/demoHarness'

const demo = vi.hoisted(() => ({ backend: null }))

vi.mock('./supabaseClient', async () => {
  const { createDemoBackend } = await import('./demo/backend')
  const { createDemoSupabase } = await import('./demo/install')
  demo.backend = createDemoBackend({ storage: null })
  return { default: createDemoSupabase({ backend: demo.backend, reload: () => {} }) }
})

import App from './App'

vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 3000 })

let harness

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.clear()
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

const currentTab = () => document.querySelector('[aria-current="page"]')?.getAttribute('aria-label') ?? document.querySelector('[aria-current="page"]')?.textContent.trim()
const tourCard = name => screen.findByRole('dialog', { name }, { timeout: 5000 })

describe('first-time walkthrough (#355)', () => {
  it('does not show for someone who has used the app before', async () => {
    render(<App />)
    await screen.findAllByRole('button', { name: 'Library' }, { timeout: 5000 })
    await new Promise(r => setTimeout(r, 300))
    expect(screen.queryByRole('dialog', { name: 'Welcome to Bummer' })).not.toBeInTheDocument()
  })

  it('shows once after the setup wizard, walks the tabs, and stays gone after Skip', async () => {
    localStorage.setItem('bummer_tour_pending', '1')
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    await tourCard('Welcome to Bummer')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await tourCard('Playback')
    // Playback, Home, Albums, then the Filter step opens the Library tab.
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await tourCard('Home')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await tourCard('Filter')
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Library view' })).toBeVisible())
    await user.click(screen.getByRole('button', { name: 'Skip tour' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filter' })).not.toBeInTheDocument())
    expect(localStorage.getItem('bummer_tour_pending')).toBeNull()
    unmount()
    render(<App />)
    await screen.findAllByRole('button', { name: 'Library' }, { timeout: 5000 })
    await new Promise(r => setTimeout(r, 300))
    expect(screen.queryByRole('dialog', { name: 'Welcome to Bummer' })).not.toBeInTheDocument()
  })

  it('opens again from Settings', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click((await screen.findAllByRole('button', { name: 'Settings' }, { timeout: 5000 }))[0])
    await user.click(await screen.findByRole('button', { name: /Take the tour/ }))
    await tourCard('Welcome to Bummer')
  })

  it('ends on the Settings page, then goes back to Home when done', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click((await screen.findAllByRole('button', { name: 'Settings' }, { timeout: 5000 }))[0])
    await user.click(await screen.findByRole('button', { name: /Take the tour/ }))
    await tourCard('Welcome to Bummer')
    while (!screen.queryByRole('dialog', { name: 'That’s it' })) {
      await user.click(screen.getByRole('button', { name: 'Next' }))
    }
    await waitFor(() => expect(currentTab()).toBe('Settings'))
    expect(screen.getByRole('button', { name: /Take the tour/ })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(currentTab()).toBe('Home'))
  })

  it('goes back to Home when skipped', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click((await screen.findAllByRole('button', { name: 'Settings' }, { timeout: 5000 }))[0])
    await user.click(await screen.findByRole('button', { name: /Take the tour/ }))
    await tourCard('Welcome to Bummer')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await tourCard('Filter')
    await user.click(screen.getByRole('button', { name: 'Skip tour' }))
    await waitFor(() => expect(currentTab()).toBe('Home'))
  })

  it('opens from ?tour=1', async () => {
    window.history.replaceState({}, '', '/?tour=1')
    render(<App />)
    await tourCard('Welcome to Bummer')
    expect(window.location.search).toBe('')
  })
})
