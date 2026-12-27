// Back returns to the screen you came from (#336), end to end through the
// real App and the demo backend: album -> artist -> album -> label unwinds one
// step per Back, the browser's back does the same, and switching tabs drops
// the trail (the Library still resets when you leave it, #300).
import { act, configure, render, screen, waitFor, within } from '@testing-library/react'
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
})

const albumNamed = name => demo.backend.state.albums.find(a => a.name === name)
// The topmost page's Back: an album page sits over the page it came from.
const backButton = () => {
  const top = screen.queryByTestId('album-page') ?? screen.queryByTestId('group-page') ?? document.body
  return within(top).getByRole('button', { name: 'Back' })
}

const nav = () => within(document.querySelector('nav'))

async function openAlbumFromLibrary(title) {
  const user = userEvent.setup()
  // A button query over the whole App walks every row of every mounted tab
  // and takes seconds on a CI runner (#340), so look only in the tab bar.
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull(), { timeout: 3000 })
  await user.click(nav().getByRole('button', { name: 'Library' }))
  await user.type(screen.getByPlaceholderText('Search…'), title)
  await user.click(await screen.findByTestId(`library-row-${albumNamed(title).service_id}`, {}, { timeout: 3000 }))
  await expectAlbumPage(title)
  return user
}

async function expectAlbumPage(title) {
  const page = await screen.findByTestId('album-page')
  await within(page).findByRole('heading', { name: title, level: 2 })
  return page
}

const groupHeading = name => screen.findByRole('heading', { name, level: 2 })

async function expectLibraryList() {
  await waitFor(() => expect(screen.queryByTestId('album-page')).toBeNull())
  expect(screen.queryByTestId('group-page')).toBeNull()
  expect(screen.getByRole('tab', { name: 'Albums', selected: true })).toBeInTheDocument()
}

describe('Back returns to where you came from', () => {
  it('a reload starts a fresh trail: Back still reaches the first screen', async () => {
    // A history entry left by an earlier page (a reload keeps its state).
    window.history.pushState({ bummerNav: 5 }, '')
    render(<App />)
    const user = await openAlbumFromLibrary('Brass Republic')
    await user.click(within(screen.getByTestId('album-page')).getByRole('button', { name: 'Blue Lantern' }))
    await groupHeading('Blue Lantern')
    act(() => window.history.back())
    await expectAlbumPage('Brass Republic')
    act(() => window.history.back())
    await expectLibraryList()
  })

  it('album -> artist: Back returns to the album, then to the list', async () => {
    render(<App />)
    const user = await openAlbumFromLibrary('Brass Republic')
    expect(backButton()).toHaveTextContent('Library')

    await user.click(within(screen.getByTestId('album-page')).getByRole('button', { name: 'Kwame Asante Big Band' }))
    await groupHeading('Kwame Asante Big Band')
    expect(backButton()).toHaveTextContent('Album')

    await user.click(backButton())
    await expectAlbumPage('Brass Republic')
    expect(screen.queryByTestId('group-page')).toBeNull()

    await user.click(backButton())
    await expectLibraryList()
    // The list is as it was left, search included.
    expect(screen.getByPlaceholderText('Search…')).toHaveValue('Brass Republic')
  })

  it('album -> artist -> album -> label unwinds one step per Back', async () => {
    render(<App />)
    const user = await openAlbumFromLibrary('Brass Republic')
    await user.click(within(screen.getByTestId('album-page')).getByRole('button', { name: 'Kwame Asante Big Band' }))
    await groupHeading('Kwame Asante Big Band')

    await user.click(await within(screen.getByTestId('group-page')).findByText('Swing Kumasi'))
    const page = await expectAlbumPage('Swing Kumasi')
    expect(backButton()).toHaveTextContent('Artist')
    await user.click(within(page).getByRole('button', { name: 'Blue Lantern' }))
    await groupHeading('Blue Lantern')
    expect(screen.getByTestId('label-meta')).toBeInTheDocument()
    expect(backButton()).toHaveTextContent('Album')

    await user.click(backButton())
    await expectAlbumPage('Swing Kumasi')

    await user.click(backButton())
    await waitFor(() => expect(screen.queryByTestId('album-page')).toBeNull())
    await groupHeading('Kwame Asante Big Band')
    expect(screen.getByTestId('artist-meta')).toBeInTheDocument()

    await user.click(backButton())
    await expectAlbumPage('Brass Republic')

    await user.click(backButton())
    await expectLibraryList()
  })

  it("the browser's back button does the same as Back", async () => {
    render(<App />)
    const user = await openAlbumFromLibrary('Brass Republic')
    await user.click(within(screen.getByTestId('album-page')).getByRole('button', { name: 'Blue Lantern' }))
    await groupHeading('Blue Lantern')

    act(() => window.history.back())
    await expectAlbumPage('Brass Republic')

    act(() => window.history.back())
    await expectLibraryList()
  })

  it('a tag link on the album page: Back returns to the album', async () => {
    render(<App />)
    const { collections, collectionAlbums } = demo.backend.state
    const tag = collections.find(c => c.name === 'Just one')
    const album = demo.backend.state.albums.find(a => a.service_id === collectionAlbums[tag.id][0])
    const user = await openAlbumFromLibrary(album.name)

    await user.click(within(screen.getByTestId('album-page')).getByRole('button', { name: 'Just one' }))
    await waitFor(() => expect(screen.queryByTestId('album-page')).toBeNull())
    expect(backButton()).toHaveTextContent('Album')

    await user.click(backButton())
    await expectAlbumPage(album.name)
  })

  it('switching tabs drops the trail; the Library opens on its list again', async () => {
    render(<App />)
    const user = await openAlbumFromLibrary('Brass Republic')
    await user.click(within(screen.getByTestId('album-page')).getByRole('button', { name: 'Kwame Asante Big Band' }))
    await groupHeading('Kwame Asante Big Band')

    await user.click(nav().getByRole('button', { name: 'Home' }))
    await user.click(nav().getByRole('button', { name: 'Library' }))
    await waitFor(() => expect(screen.queryByTestId('group-page')).toBeNull())
    expect(screen.queryByTestId('album-page')).toBeNull()

    // The browser's back has nothing of the old trail to bring back.
    act(() => window.history.back())
    await new Promise(r => setTimeout(r, 50))
    expect(screen.queryByTestId('group-page')).toBeNull()
    expect(screen.queryByTestId('album-page')).toBeNull()
  })
})

describe('Tags section on the phone (#354)', () => {
  it('a tag opens as its own page; an album from it comes back to it; Back returns to the tree', async () => {
    const realMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }))
    try {
      render(<App />)
      const user = userEvent.setup()
      await user.click((await screen.findAllByRole('button', { name: 'Tags' }, { timeout: 3000 }))[0])
      const tree = await screen.findByRole('tree', { name: 'Tags' })
      const row = name => within(tree).getAllByRole('treeitem').find(el => el.querySelector('.font-semibold')?.textContent === name)
      await waitFor(() => expect(row('No folder')).toBeTruthy())
      await user.click(row('No folder'))
      await user.click(row('Car'))

      const pane = await screen.findByTestId('tag-albums')
      expect(within(pane).getByRole('heading', { name: 'Car' })).toBeInTheDocument()
      expect(screen.queryByRole('tree', { name: 'Tags' })).toBeNull()
      const bar = screen.getByTestId('page-bar')
      expect(within(bar).getByText('Tags')).toBeInTheDocument()

      const tile = await waitFor(() => {
        const el = pane.querySelector('[data-testid^="library-tile-"]')
        expect(el).toBeTruthy()
        return el
      })
      await user.click(tile)
      const page = await screen.findByTestId('album-page')
      expect(within(page).getByText('Tag')).toBeInTheDocument()
      await user.click(backButton())
      await waitFor(() => expect(screen.queryByTestId('album-page')).toBeNull())
      expect(within(screen.getByTestId('tag-albums')).getByRole('heading', { name: 'Car' })).toBeInTheDocument()

      await user.click(within(screen.getByTestId('page-bar')).getByRole('button', { name: 'Back' }))
      await screen.findByRole('tree', { name: 'Tags' })
      expect(screen.queryByTestId('tag-albums')).toBeNull()
      // The folder opened before is still open.
      expect(row('Car')).toBeTruthy()
    } finally {
      window.matchMedia = realMatchMedia
    }
  })
})

describe('tapping Tags while a tag is open (#343, #354)', () => {
  it('goes back to the tag tree', async () => {
    render(<App />)
    const user = userEvent.setup()
    const railTags = async () => within(await screen.findByRole('navigation', { name: 'Main' }, { timeout: 3000 })).getByRole('button', { name: 'Tags' })
    await user.click(await railTags())
    const tree = await screen.findByRole('tree', { name: 'Tags' })
    const row = name => within(tree).getAllByRole('treeitem').find(el => el.querySelector('.font-semibold')?.textContent === name)
    await waitFor(() => expect(row('No folder')).toBeTruthy())
    await user.click(row('No folder'))
    await user.click(row('Car'))
    await screen.findByTestId('tag-albums')
    await user.click(await railTags())
    await waitFor(() => expect(screen.queryByTestId('tag-albums')).toBeNull())
    expect(screen.getByRole('tree', { name: 'Tags' })).toBeVisible()
  })
})

// Tapping the tab you are already on (#343): from a page deeper in the tab it
// goes back to the tab's main screen; on the main screen it scrolls to the top.
describe('tapping the active tab', () => {
  const rail = () => within(screen.getByRole('navigation', { name: 'Main' }))
  const railButton = async name => within(await screen.findByRole('navigation', { name: 'Main' }, { timeout: 3000 })).getByRole('button', { name })

  function scrolledDown(el, top = 400) {
    let value = top
    Object.defineProperty(el, 'scrollTop', { get: () => value, set: v => { value = v }, configurable: true })
    el.scrollTo = vi.fn(({ top: t }) => { value = t })
    return el
  }

  it('on an album page: back to the Library list, trail dropped', async () => {
    render(<App />)
    const user = await openAlbumFromLibrary('Brass Republic')
    await user.click(within(screen.getByTestId('album-page')).getByRole('button', { name: 'Kwame Asante Big Band' }))
    await groupHeading('Kwame Asante Big Band')
    await user.click(await within(screen.getByTestId('group-page')).findByText('Swing Kumasi'))
    await expectAlbumPage('Swing Kumasi')

    await user.click(rail().getByRole('button', { name: 'Library' }))
    await expectLibraryList()
    // Search on the main screen is kept: it's that screen's own state.
    expect(screen.getByPlaceholderText('Search…')).toHaveValue('Brass Republic')

    act(() => window.history.back())
    await new Promise(r => setTimeout(r, 50))
    expect(screen.queryByTestId('group-page')).toBeNull()
    expect(screen.queryByTestId('album-page')).toBeNull()
  })

  it('on an artist page opened from the Artists list: back to that list', async () => {
    render(<App />)
    const user = userEvent.setup()
    await user.click(await railButton('Library'))
    await user.click(await screen.findByRole('tab', { name: 'Artists' }))
    await user.click(await screen.findByRole('button', { name: /Kwame Asante Big Band/ }))
    await groupHeading('Kwame Asante Big Band')

    await user.click(rail().getByRole('button', { name: 'Library' }))
    await waitFor(() => expect(screen.queryByTestId('group-page')).toBeNull())
    expect(screen.getByRole('tab', { name: 'Artists', selected: true })).toBeInTheDocument()
  })

  it('on the Library list: scrolls it to the top and stays put', async () => {
    render(<App />)
    const user = userEvent.setup()
    await user.click(await railButton('Library'))
    const list = scrolledDown(await screen.findByTestId('library-list-scroll'))

    await user.click(rail().getByRole('button', { name: 'Library' }))
    expect(list.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    expect(list.scrollTop).toBe(0)
    expect(screen.getByRole('tab', { name: 'Albums', selected: true })).toBeInTheDocument()
  })

  it('on Home: scrolls Home to the top', async () => {
    render(<App />)
    const user = userEvent.setup()
    await railButton('Home')
    const home = scrolledDown(document.querySelector('[data-tab="home"]'))
    await user.click(rail().getByRole('button', { name: 'Home' }))
    expect(home.scrollTop).toBe(0)
  })

  it('a tab that is not open yet just opens, without scrolling the one you left', async () => {
    render(<App />)
    const user = userEvent.setup()
    await railButton('Home')
    const home = scrolledDown(document.querySelector('[data-tab="home"]'))
    await user.click(rail().getByRole('button', { name: 'Digest' }))
    expect(home.scrollTop).toBe(400)
    expect(home.scrollTo).not.toHaveBeenCalled()
  })
})
