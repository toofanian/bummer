// Swipe from the left edge to go back (#342), through the real App on a
// phone-sized screen and the demo backend: the album page follows the finger
// with the screen it came from shown underneath, and letting go far enough
// goes back to that screen, as Back does (#336).
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
let originalMatchMedia

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  originalMatchMedia = window.matchMedia
  window.matchMedia = vi.fn().mockImplementation(query => ({
    matches: query.includes('max-width'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  localStorage.clear()
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  window.matchMedia = originalMatchMedia
  vi.restoreAllMocks()
  localStorage.clear()
})

const albumNamed = name => demo.backend.state.albums.find(a => a.name === name)
const touch = x => ({ touches: [{ clientX: x, clientY: 300 }], changedTouches: [{ clientX: x, clientY: 300 }] })

async function openAlbumFromLibrary(title) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Library' }, { timeout: 3000 }))
  await user.click(await screen.findByRole('button', { name: 'Search' }))
  await user.type(await screen.findByPlaceholderText('Search…'), title)
  await user.click(await screen.findByTestId(`library-row-${albumNamed(title).service_id}`, {}, { timeout: 3000 }))
  const page = await screen.findByTestId('album-page')
  await within(page).findByRole('heading', { name: title, level: 2 })
  return page
}

describe('Swipe from the left edge to go back (phone)', () => {
  it('drags the album page off to the Library it came from', async () => {
    render(<App />)
    const page = await openAlbumFromLibrary('Brass Republic')
    const content = screen.getByTestId('mobile-content-area')

    fireEvent.touchStart(page, touch(4))
    fireEvent.touchMove(page, touch(40))
    fireEvent.touchMove(page, touch(700))
    // The page moves with the finger, the Library shows underneath.
    expect(content.style.transform).toBe('translate3d(696px, 0, 0)')
    const under = document.body.querySelector(':scope > [inert][aria-hidden="true"]')
    expect(under).not.toBeNull()
    expect(under.querySelector('input[placeholder="Search…"]').value).toBe('Brass Republic')

    fireEvent.touchEnd(page, touch(700))
    await waitFor(() => expect(screen.queryByTestId('album-page')).toBeNull())
    await waitFor(() => expect(document.body.querySelector(':scope > [inert][aria-hidden="true"]')).toBeNull())
    expect(screen.getByPlaceholderText('Search…')).toHaveValue('Brass Republic')
    expect(content.style.transform).toBe('')
  })

  it('a short drag springs back and stays on the album', async () => {
    render(<App />)
    const page = await openAlbumFromLibrary('Brass Republic')
    fireEvent.touchStart(page, touch(4))
    fireEvent.touchMove(page, touch(20))
    await new Promise(r => setTimeout(r, 400)) // slow, not a flick
    fireEvent.touchMove(page, touch(60))
    fireEvent.touchEnd(page, touch(60))
    await waitFor(() => expect(screen.getByTestId('mobile-content-area').style.transform).toBe(''))
    expect(screen.getByTestId('album-page')).toBeInTheDocument()
  })

  it('a page slides in from the right as it opens, and Back slides it out', async () => {
    render(<App />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Library' }, { timeout: 3000 }))
    await user.click(await screen.findByRole('button', { name: 'Search' }))
    await user.type(await screen.findByPlaceholderText('Search…'), 'Brass Republic')
    const content = screen.getByTestId('mobile-content-area')
    await user.click(await screen.findByTestId(`library-row-${albumNamed('Brass Republic').service_id}`))
    const page = await screen.findByTestId('album-page')
    // Gliding in over the Library.
    expect(content.style.transition).toMatch(/transform/)
    await waitFor(() => expect(content.style.transform).toBe(''))

    await user.click(within(page).getByRole('button', { name: 'Back' }))
    // Sliding out to the right before the Library comes back.
    expect(content.style.transform).toMatch(/translate3d\(\d+px, 0, 0\)/)
    expect(screen.getByTestId('album-page')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('album-page')).toBeNull())
    await waitFor(() => expect(content.style.transform).toBe(''))
  })

  it('does nothing on a tab screen, where there is nothing to go back to', async () => {
    render(<App />)
    await screen.findByRole('button', { name: 'Library' }, { timeout: 3000 })
    const content = screen.getByTestId('mobile-content-area')
    fireEvent.touchStart(content, touch(4))
    const notPrevented = fireEvent.touchMove(content, touch(300))
    fireEvent.touchEnd(content, touch(300))
    expect(notPrevented).toBe(true)
    expect(content.style.transform).toBe('')
  })
})
