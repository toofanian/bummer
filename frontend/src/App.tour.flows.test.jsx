// First-time walkthrough (#355), end to end through the real App and the demo
// backend: it shows once after the Spotify setup wizard, walks the real tabs,
// can be skipped, and opens again from Settings.
import { configure, render, screen, waitFor, within } from '@testing-library/react'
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

// The test setup marks the tour as seen everywhere else; these tests use the real state.
vi.unmock('./tour/tourState')

vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 3000 })

let harness

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.clear()
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  localStorage.setItem('bummer_tour_seen', '1')
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

const currentTab = () => document.querySelector('[aria-current="page"]')?.getAttribute('aria-label') ?? document.querySelector('[aria-current="page"]')?.textContent.trim()
// Role queries over the whole App are slow in jsdom; look inside the tour card only.
const tourButton = name => within(document.querySelector('[role="dialog"][aria-labelledby="tour-title"]')).getByRole('button', { name })
const tourTitle = () => document.getElementById('tour-title')?.textContent
const tourCard = name => screen.findByRole('dialog', { name }, { timeout: 5000 })

describe('first-time walkthrough (#355)', () => {
  it('does not show again once it has been seen', async () => {
    render(<App />)
    await screen.findAllByRole('button', { name: 'Library' }, { timeout: 5000 })
    await new Promise(r => setTimeout(r, 300))
    expect(screen.queryByRole('dialog', { name: 'Welcome to Bummer' })).not.toBeInTheDocument()
  })

  it('shows once to someone already using the app who has not seen it (#391)', async () => {
    localStorage.removeItem('bummer_tour_seen')
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    await tourCard('Welcome to Bummer')
    await user.click(tourButton('Skip tour'))
    await waitFor(() => expect(tourTitle()).toBeUndefined())
    expect(localStorage.getItem('bummer_tour_seen')).toBe('1')
    unmount()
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
    await user.click(tourButton('Next'))
    await tourCard('Playback')
    // Playback, Home, Albums, then the Library step opens the Library tab.
    await user.click(tourButton('Next'))
    await tourCard('Home')
    await user.click(tourButton('Next'))
    await tourCard('Rows')
    await user.click(tourButton('Next'))
    await user.click(tourButton('Next'))
    await tourCard('Library')
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Library view' })).toBeVisible())
    await user.click(tourButton('Next'))
    await tourCard('Search')
    expect(document.querySelector('[data-tour="library-search"]')).toBeVisible()
    await user.click(tourButton('Next'))
    await tourCard('Filter')
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Library view' })).toBeVisible())
    await user.click(tourButton('Skip tour'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filter' })).not.toBeInTheDocument())
    expect(localStorage.getItem('bummer_tour_pending')).toBeNull()
    unmount()
    render(<App />)
    await screen.findAllByRole('button', { name: 'Library' }, { timeout: 5000 })
    await new Promise(r => setTimeout(r, 300))
    expect(screen.queryByRole('dialog', { name: 'Welcome to Bummer' })).not.toBeInTheDocument()
  })

  it('after connecting a service, someone who took the tour gets only the Playback step (#397)', async () => {
    localStorage.setItem('bummer_tour_pending', 'playback')
    const user = userEvent.setup()
    render(<App />)
    await tourCard('Playback')
    expect(screen.queryByRole('dialog', { name: 'Welcome to Bummer' })).not.toBeInTheDocument()
    await user.click(tourButton('Done'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Playback' })).not.toBeInTheDocument())
    expect(localStorage.getItem('bummer_tour_pending')).toBeNull()
  })

  it('a new account\'s tour shows its Abbey Road (#397)', async () => {
    demo.backend.startNew()
    localStorage.removeItem('spotify_client_id')
    localStorage.setItem('bummer_tour_pending', '1')
    const user = userEvent.setup()
    render(<App />)
    await tourCard('Welcome to Bummer')
    while (tourTitle() !== 'Albums') await user.click(tourButton('Next'))
    expect(document.querySelector('[data-tour="album-tile"]')).toHaveAttribute('data-testid', 'album-item-mb:9162580e-5df4-32de-80cc-f45a8d8a9b1d')
    while (tourTitle() !== 'Rotation') await user.click(tourButton('Next'))
    expect(document.querySelector('[data-tour="rotation"]')).not.toBeNull()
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
    while (tourTitle() !== 'That’s it') await user.click(tourButton('Next'))
    await waitFor(() => expect(currentTab()).toBe('Settings'))
    expect(document.querySelector('[data-tour="help"]')).toBeVisible()
    await user.click(tourButton('Done'))
    await waitFor(() => expect(currentTab()).toBe('Home'))
  })

  it('goes back to Home when skipped', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click((await screen.findAllByRole('button', { name: 'Settings' }, { timeout: 5000 }))[0])
    await user.click(await screen.findByRole('button', { name: /Take the tour/ }))
    await tourCard('Welcome to Bummer')
    while (tourTitle() !== 'Filter') await user.click(tourButton('Next'))
    await user.click(tourButton('Skip tour'))
    await waitFor(() => expect(currentTab()).toBe('Home'))
  })

  it('opens from ?tour=1', async () => {
    window.history.replaceState({}, '', '/?tour=1')
    render(<App />)
    await tourCard('Welcome to Bummer')
    expect(window.location.search).toBe('')
  })
})
