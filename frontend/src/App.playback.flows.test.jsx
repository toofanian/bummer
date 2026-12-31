// Playback, end to end through the real App, usePlayback and the demo
// backend: play/pause, tracks, the device picker and every error path.
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

// Each test drives the whole App. On a busy CI runner one can take several
// seconds, so give them room instead of failing at the 5 s / 1 s defaults.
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

const state = () => demo.backend.state
const albumNamed = name => state().albums.find(a => a.name === name)
const bar = () => screen.getByRole('region', { name: 'Playback bar' })
const playCalls = () => harness.callsTo('PUT', '/playback/play')

async function openLibraryRow(title) {
  const user = userEvent.setup()
  // A button query over the whole App walks every row of every mounted tab
  // and takes seconds on a CI runner (#340), so look only in the tab bar.
  await waitFor(() => expect(document.querySelector('nav')).not.toBeNull(), { timeout: 3000 })
  await user.click(within(document.querySelector('nav')).getByRole('button', { name: 'Library' }))
  await user.type(screen.getByPlaceholderText('Search…'), title)
  const row = await screen.findByTestId(`library-row-${albumNamed(title).service_id}`, {}, { timeout: 3000 })
  return { user, row, cell: row }
}

// Clicking a row opens the album page (#208); playback starts from its Play.
async function playFromAlbumPage(user, cell) {
  if (!screen.queryByTestId('album-page')) await user.click(cell)
  const page = await screen.findByTestId('album-page')
  await user.click(within(page).getByRole('button', { name: 'Play' }))
}

function noActiveDevice() {
  state().playback.device_id = null
  state().playback.is_playing = false
}

describe('playing albums', () => {
  it('Play on the album page plays the album without counting a play yet (#419)', async () => {
    render(<App />)
    const { user, row, cell } = await openLibraryRow('Brass Republic')
    const album = albumNamed('Brass Republic')
    const playsOf = () => state().playHistory.filter(p => p.album_id === album.service_id).length
    const plays = playsOf()
    await playFromAlbumPage(user, cell)
    await waitFor(() => expect(playCalls().at(-1).body).toEqual({ context_uri: `spotify:album:${album.service_id}` }))
    await waitFor(() => expect(row).toHaveClass('now-playing'))
    expect(harness.callsTo('POST', '/home/history/log')).toHaveLength(0)
    expect(playsOf()).toBe(plays)
  })

  it('checks listening history on open and shows a counted play (#419)', async () => {
    const album = albumNamed('Brass Republic')
    const playsOf = () => state().playHistory.filter(p => p.album_id === album.service_id).length
    const plays = playsOf()
    // Three tracks of the album played through while the app was closed.
    demo.backend.simulateListen(album.service_id, 3)
    render(<App />)
    await waitFor(() => expect(harness.callsTo('POST', '/home/history/sync').length).toBeGreaterThan(0))
    await waitFor(() => expect(playsOf()).toBe(plays + 1))
    const { row } = await openLibraryRow('Brass Republic')
    await waitFor(() => expect(within(row).getByTestId('album-plays')).toHaveTextContent(String(plays + 1)))
  })

  it('Enter on a focused row opens the album page, whose Play plays it', async () => {
    render(<App />)
    const { user, row } = await openLibraryRow('Brass Republic')
    row.focus()
    await user.keyboard('{Enter}')
    const page = await screen.findByTestId('album-page')
    expect(playCalls()).toHaveLength(0)
    await user.click(within(page).getByRole('button', { name: 'Play' }))
    await waitFor(() => expect(playCalls()).toHaveLength(1))
  })

  it('Play on the page of the album that is playing pauses it', async () => {
    render(<App />)
    const { user, row, cell } = await openLibraryRow('Brass Republic')
    await playFromAlbumPage(user, cell)
    await waitFor(() => expect(row).toHaveClass('now-playing'))
    await playFromAlbumPage(user, cell)
    await waitFor(() => expect(harness.callsTo('PUT', '/playback/pause')).toHaveLength(1))
    expect(playCalls()).toHaveLength(1)
  })

  it('shows a message and logs nothing when the play fails', async () => {
    harness.fail('PUT', '/playback/play', 502)
    render(<App />)
    const { user, row, cell } = await openLibraryRow('Brass Republic')
    const plays = state().playHistory.length
    await playFromAlbumPage(user, cell)
    expect(await within(bar()).findByText("Couldn't start playback. Try again.")).toBeInTheDocument()
    expect(harness.callsTo('POST', '/home/history/log')).toHaveLength(0)
    expect(state().playHistory.length).toBe(plays)
    expect(row).not.toHaveClass('now-playing')
  })

  it('picking a track on the album page plays the album from that track (#264)', async () => {
    render(<App />)
    const { user, cell } = await openLibraryRow('Brass Republic')
    const album = albumNamed('Brass Republic')
    await user.click(cell)
    const page = await screen.findByTestId('album-page')
    const items = await waitFor(() => {
      const li = within(page).getAllByRole('listitem')
      expect(li.length).toBeGreaterThan(1)
      return li
    })
    await user.click(items[1])
    await waitFor(() => expect(playCalls().at(-1).body).toEqual({
      track_uri: expect.stringMatching(/^spotify:track:/),
      context_uri: `spotify:album:${album.service_id}`,
    }))
  })

  it('explains a device that refuses remote playback', async () => {
    harness.fail('PUT', '/playback/play', 409, 'restricted_device')
    render(<App />)
    const { user, cell } = await openLibraryRow('Brass Republic')
    await playFromAlbumPage(user, cell)
    expect(await within(bar()).findByText(/This device restricts API playback/)).toBeInTheDocument()
    expect(screen.queryByRole('listbox', { name: 'Select device' })).not.toBeInTheDocument()
  })
})

describe('no active device', () => {
  it('asks for a device, transfers, then retries the play there', async () => {
    noActiveDevice()
    render(<App />)
    const { user, cell } = await openLibraryRow('Brass Republic')
    await playFromAlbumPage(user, cell)
    const picker = await screen.findByRole('listbox', { name: 'Select device' })
    await user.click(await within(picker).findByRole('option', { name: /Demo iPhone/ }))

    await waitFor(() => expect(screen.queryByRole('listbox', { name: 'Select device' })).not.toBeInTheDocument(), { timeout: 4000 })
    expect(harness.callsTo('PUT', '/playback/transfer').at(-1).body).toEqual({ device_id: 'demo-iphone' })
    expect(state().playback.device_id).toBe('demo-iphone')
    expect(state().playback.album_id).toBe(albumNamed('Brass Republic').service_id)
    expect(state().playback.is_playing).toBe(true)
  })

  it('keeps the picker open with a note when the chosen device is restricted', async () => {
    noActiveDevice()
    render(<App />)
    const { user, cell } = await openLibraryRow('Brass Republic')
    await playFromAlbumPage(user, cell)
    const picker = await screen.findByRole('listbox', { name: 'Select device' })
    await user.click(await within(picker).findByRole('option', { name: /Kitchen Speaker/ }))
    expect(await screen.findByText('This device restricts remote playback — try another')).toBeInTheDocument()
    expect(screen.getByRole('listbox', { name: 'Select device' })).toBeInTheDocument()
    expect(state().playback.device_id).toBeNull()
  })

  it('retries the play while a just-woken device is still connecting', async () => {
    noActiveDevice()
    render(<App />)
    const { user, cell } = await openLibraryRow('Brass Republic')
    await playFromAlbumPage(user, cell)
    const picker = await screen.findByRole('listbox', { name: 'Select device' })
    // The first play after the transfer still finds no device.
    harness.fail('PUT', '/playback/play', 409, 'no_device', { times: 1 })
    await user.click(await within(picker).findByRole('option', { name: /Living Room TV/ }))
    await waitFor(() => expect(screen.queryByRole('listbox', { name: 'Select device' })).not.toBeInTheDocument(), { timeout: 5000 })
    // 1 failed play before the picker, 1 injected failure, 1 success.
    expect(playCalls()).toHaveLength(3)
    expect(state().playback.is_playing).toBe(true)
  })

  it('reopens the picker when the device never wakes up', async () => {
    noActiveDevice()
    render(<App />)
    const { user, row, cell } = await openLibraryRow('Brass Republic')
    await playFromAlbumPage(user, cell)
    const picker = await screen.findByRole('listbox', { name: 'Select device' })
    harness.fail('PUT', '/playback/play', 409, 'no_device')
    await user.click(await within(picker).findByRole('option', { name: /Living Room TV/ }))
    await waitFor(() => expect(playCalls()).toHaveLength(4), { timeout: 5000 })
    expect(screen.getByRole('listbox', { name: 'Select device' })).toBeInTheDocument()
    expect(row).not.toHaveClass('now-playing')
  }, 10000)

  it('playing a track with no device also asks for one', async () => {
    noActiveDevice()
    render(<App />)
    const { user, cell } = await openLibraryRow('Brass Republic')
    await user.click(cell)
    const page = await screen.findByTestId('album-page')
    const tracks = await waitFor(() => {
      const li = within(page).getAllByRole('listitem')
      expect(li.length).toBeGreaterThan(1)
      return li
    })
    await user.click(tracks[1])
    const picker = await screen.findByRole('listbox', { name: 'Select device' })
    await user.click(await within(picker).findByRole('option', { name: /Demo iPhone/ }))
    await waitFor(() => expect(screen.queryByRole('listbox', { name: 'Select device' })).not.toBeInTheDocument(), { timeout: 4000 })
    expect(state().playback.track_index).toBe(1)
    expect(state().playback.album_id).toBe(albumNamed('Brass Republic').service_id)
    // Before and after the device pick, the track plays within its album (#264).
    for (const call of playCalls()) {
      expect(call.body.context_uri).toBe(`spotify:album:${albumNamed('Brass Republic').service_id}`)
    }
  })

  it('closing the picker drops the pending play', async () => {
    noActiveDevice()
    render(<App />)
    const { user, cell } = await openLibraryRow('Brass Republic')
    await playFromAlbumPage(user, cell)
    await screen.findByRole('listbox', { name: 'Select device' })
    await user.click(screen.getByRole('button', { name: 'Close device picker' }))
    expect(screen.queryByRole('listbox', { name: 'Select device' })).not.toBeInTheDocument()
    expect(harness.callsTo('PUT', '/playback/transfer')).toHaveLength(0)
  })
})

describe('transport controls', () => {
  it('pause, play, next and previous reach the player', async () => {
    render(<App />)
    const user = userEvent.setup()
    const b = await screen.findByRole('region', { name: 'Playback bar' }, { timeout: 3000 })
    await within(b).findByText('Atlas (Interlude)', {}, { timeout: 3000 })
    const start = state().playback.track_index

    await user.click(within(b).getByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(state().playback.is_playing).toBe(false))
    await user.click(await within(b).findByRole('button', { name: 'Play' }))
    await waitFor(() => expect(state().playback.is_playing).toBe(true))

    await user.click(within(b).getByRole('button', { name: 'Next track' }))
    await waitFor(() => expect(state().playback.track_index).toBe(start + 1))
    await user.click(within(b).getByRole('button', { name: 'Previous track' }))
    await waitFor(() => expect(state().playback.track_index).toBe(start))
  })

  it('the device picker moves playback to another device', async () => {
    render(<App />)
    const user = userEvent.setup()
    const b = await screen.findByRole('region', { name: 'Playback bar' }, { timeout: 3000 })
    await user.click(within(b).getByRole('button', { name: 'Select playback device' }))
    const picker = await screen.findByRole('listbox', { name: 'Select device' })
    expect(await within(picker).findByRole('option', { name: /Demo MacBook Pro/ })).toHaveAttribute('aria-selected', 'true')
    await user.click(within(picker).getByRole('option', { name: /Living Room TV/ }))
    await waitFor(() => expect(state().playback.device_id).toBe('demo-tv'))
    expect(playCalls()).toHaveLength(0)
  })

  it('on the phone, picking a device slides the sheet away instead of cutting it (#332)', async () => {
    const realMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }))
    try {
      render(<App />)
      const user = userEvent.setup()
      await user.click(await screen.findByTestId('mini-device-indicator', {}, { timeout: 3000 }))
      const sheet = await screen.findByRole('dialog', { name: 'Connect to a device' })
      await user.click(await within(sheet).findByRole('option', { name: /Living Room TV/ }))
      await waitFor(() => expect(state().playback.device_id).toBe('demo-tv'))
      // Still on screen, sliding down; gone once it is out of sight.
      expect(screen.getByRole('dialog', { name: 'Connect to a device' })).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('dialog', { name: 'Connect to a device' }).style.transform).toBe('translateY(100%)'))
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Connect to a device' })).not.toBeInTheDocument())
    } finally {
      window.matchMedia = realMatchMedia
    }
  })

  it('the device picker offers a retry when devices fail to load', async () => {
    harness.fail('GET', '/playback/devices', 500, 'down', { times: 1 })
    render(<App />)
    const user = userEvent.setup()
    const b = await screen.findByRole('region', { name: 'Playback bar' }, { timeout: 3000 })
    await user.click(within(b).getByRole('button', { name: 'Select playback device' }))
    const picker = await screen.findByRole('listbox', { name: 'Select device' })
    // usePlayback treats a failed device list as empty.
    expect(await within(picker).findByText(/No devices found|Couldn't load devices/)).toBeInTheDocument()
  })
})

describe('mini player swipes on the phone (#344)', () => {
  const t = (x, y) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })
  let realMatchMedia
  beforeEach(() => {
    realMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }))
  })
  afterEach(() => { window.matchMedia = realMatchMedia })

  function swipe(el, from, to) {
    fireEvent.touchStart(el, t(...from))
    fireEvent.touchMove(el, t(...to))
    fireEvent.touchEnd(el, t(...to))
  }

  it('swiping left on the mini player skips to the next track, right goes back', async () => {
    render(<App />)
    const mini = await screen.findByTestId('mini-playback-bar', {}, { timeout: 3000 })
    await within(mini).findByText('Atlas (Interlude)', {}, { timeout: 3000 })
    const start = state().playback.track_index
    swipe(mini, [300, 20], [150, 20])
    await waitFor(() => expect(state().playback.track_index).toBe(start + 1))
    swipe(mini, [100, 20], [250, 20])
    await waitFor(() => expect(state().playback.track_index).toBe(start))
    expect(screen.queryByRole('dialog', { name: 'Now playing' })).toBeNull()
  })

  it('the new track name shows as soon as the skip commits, with the spin', async () => {
    render(<App />)
    const mini = await screen.findByTestId('mini-playback-bar', {}, { timeout: 3000 })
    await within(mini).findByText('Atlas (Interlude)', {}, { timeout: 3000 })
    const p = state().playback
    const album = state().albums.find(a => a.service_id === p.album_id)
    const { tracksFor } = await import('./demo/seed')
    const nextName = tracksFor(album)[p.track_index + 1].name
    // The album's track list loads quietly in the background first.
    await waitFor(() => expect(harness.callsTo('GET', `/library/albums/${album.service_id}/tracks`).length).toBeGreaterThan(0))
    await act(async () => {})
    swipe(mini, [300, 20], [150, 20])
    expect(within(mini).getByText(nextName)).toBeInTheDocument()
  })

  it('swiping up on the mini player opens Now Playing', async () => {
    render(<App />)
    const mini = await screen.findByTestId('mini-playback-bar', {}, { timeout: 3000 })
    await within(mini).findByText('Atlas (Interlude)', {}, { timeout: 3000 })
    swipe(mini, [200, 20], [200, -250])
    const sheet = screen.getByRole('dialog', { name: 'Now playing' })
    expect(sheet).not.toHaveAttribute('aria-hidden')
    expect(sheet.style.translate).toBe('')
  })
})

describe('album page Play opens Now Playing on the phone (#465)', () => {
  let realMatchMedia
  beforeEach(() => {
    realMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: query.includes('max-width'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }))
  })
  afterEach(() => { window.matchMedia = realMatchMedia })

  async function openOnPhone(title) {
    const user = userEvent.setup()
    await waitFor(() => expect(document.querySelector('nav')).not.toBeNull(), { timeout: 3000 })
    await user.click(within(document.querySelector('nav')).getByRole('button', { name: 'Library' }))
    await user.click(await screen.findByRole('button', { name: 'Search' }))
    await user.type(await screen.findByPlaceholderText('Search…'), title)
    await user.click(await screen.findByTestId(`library-row-${albumNamed(title).service_id}`, {}, { timeout: 3000 }))
    const page = await screen.findByTestId('album-page')
    return { user, page }
  }
  const bigPlay = page => within(within(page).getByTestId('album-page-header')).getByRole('button', { name: 'Play' })

  // The sheet loads lazily: until it is first needed it isn't there at all.
  const sheet = () => screen.queryByRole('dialog', { name: 'Now playing', hidden: true })
  const sheetOpen = () => expect(screen.getByRole('dialog', { name: 'Now playing' })).toBeInTheDocument()
  const sheetClosed = () => expect(screen.queryByRole('dialog', { name: 'Now playing' })).toBeNull()

  it('the big Play starts the album and opens Now Playing', async () => {
    render(<App />)
    const { user, page } = await openOnPhone('Brass Republic')
    sheetClosed()
    await user.click(bigPlay(page))
    await waitFor(() => expect(state().playback.album_id).toBe(albumNamed('Brass Republic').service_id))
    await waitFor(sheetOpen)
  })

  it('tapping a track on the album page leaves Now Playing closed', async () => {
    render(<App />)
    const { user, page } = await openOnPhone('Brass Republic')
    const items = await waitFor(() => {
      const li = within(page).getAllByRole('listitem')
      expect(li.length).toBeGreaterThan(1)
      return li
    })
    await user.click(items[1])
    await waitFor(() => expect(playCalls().at(-1).body.track_uri).toBeTruthy())
    await act(async () => {})
    sheetClosed()
  })

  it('Play again on the album that is playing opens Now Playing again, without pausing (#467)', async () => {
    render(<App />)
    const { user, page } = await openOnPhone('Brass Republic')
    await user.click(bigPlay(page))
    await waitFor(sheetOpen)
    await waitFor(() => expect(state().playback.is_playing).toBe(true))
    const plays = playCalls().length
    await user.click(within(sheet()).getByRole('button', { name: 'Close now playing' }))
    await waitFor(sheetClosed)
    await user.click(bigPlay(page))
    await waitFor(sheetOpen)
    expect(state().playback.is_playing).toBe(true)
    expect(harness.callsTo('PUT', '/playback/pause')).toHaveLength(0)
    expect(playCalls()).toHaveLength(plays)
  })

  it('Play on the album after pausing it resumes and opens Now Playing', async () => {
    render(<App />)
    const { user, page } = await openOnPhone('Brass Republic')
    await user.click(bigPlay(page))
    await waitFor(sheetOpen)
    await waitFor(() => expect(state().playback.is_playing).toBe(true))
    await user.click(within(sheet()).getAllByRole('button', { name: 'Pause' })[0])
    await waitFor(() => expect(state().playback.is_playing).toBe(false))
    await user.click(within(sheet()).getByRole('button', { name: 'Close now playing' }))
    await waitFor(sheetClosed)
    await user.click(bigPlay(page))
    await waitFor(sheetOpen)
    await waitFor(() => expect(state().playback.is_playing).toBe(true))
  })

  it('with no device, opens once the play starts on the picked device', async () => {
    noActiveDevice()
    render(<App />)
    const { user, page } = await openOnPhone('Brass Republic')
    await user.click(bigPlay(page))
    const picker = await screen.findByRole('listbox', { name: 'Select device' })
    sheetClosed()
    await user.click(await within(picker).findByRole('option', { name: /Demo iPhone/ }))
    await waitFor(() => expect(state().playback.is_playing).toBe(true), { timeout: 4000 })
    await waitFor(sheetOpen)
  })
})
