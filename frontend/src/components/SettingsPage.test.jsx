import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn().mockResolvedValue({ error: null }) }))
vi.mock('../supabaseClient', () => ({
  default: { auth: { signOut } },
}))

vi.stubGlobal('fetch', vi.fn())

import SettingsPage from './SettingsPage'

const fakeSession = { access_token: 'supabase-jwt' }

// Phone layout: useIsMobile's (max-width) query matches.
function asPhone() {
  const orig = window.matchMedia
  window.matchMedia = vi.fn(q => ({ matches: q.includes('max-width'), media: q, addEventListener() {}, removeEventListener() {} }))
  return () => { window.matchMedia = orig }
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // Report a problem without a GitHub account (#512).
  describe('send feedback (#512)', () => {
    it('opens a form that sends the message to Bummer', async () => {
      fetch.mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), { status: 201 }))
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
      const box = await screen.findByRole('textbox', { name: /message/i })
      const send = screen.getByRole('button', { name: 'Send' })
      expect(send).toBeDisabled()
      fireEvent.change(box, { target: { value: 'Search froze after saving' } })
      fireEvent.click(send)
      await waitFor(() => expect(fetch).toHaveBeenCalled())
      const [url, init] = fetch.mock.calls.at(-1)
      expect(url).toMatch(/\/feedback$/)
      expect(init.method).toBe('POST')
      expect(JSON.parse(init.body)).toMatchObject({ message: 'Search froze after saving', page: 'settings', device: 'desktop' })
      expect(await screen.findByText(/thanks/i)).toBeInTheDocument()
    })

    it('keeps the message and says so when sending fails', async () => {
      fetch.mockResolvedValue(new Response('{}', { status: 500 }))
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
      const box = await screen.findByRole('textbox', { name: /message/i })
      fireEvent.change(box, { target: { value: 'It broke' } })
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
      expect(await screen.findByText(/couldn.t send/i)).toBeInTheDocument()
      expect(box).toHaveValue('It broke')
    })

    it('still links ideas on GitHub', async () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
      expect(await screen.findByRole('link', { name: /github/i })).toHaveAttribute('href', 'https://github.com/toofanian/bummer/discussions')
    })
  })

  describe('streaming service (#433)', () => {
    it('offers to connect one when none is connected', () => {
      const onConnectService = vi.fn()
      render(<SettingsPage onLogout={vi.fn()} session={null} serviceConnected={false} onConnectService={onConnectService} />)
      const row = screen.getByText('Streaming service').closest('[data-settings-tile]')
      expect(row).toHaveTextContent('Not connected')
      fireEvent.click(screen.getByRole('button', { name: /^streaming service/i }))
      expect(onConnectService).toHaveBeenCalled()
    })

    it('names the connected service and disconnects only after a second tap', async () => {
      const onDisconnectService = vi.fn().mockResolvedValue()
      render(<SettingsPage onLogout={vi.fn()} session={null} serviceConnected onDisconnectService={onDisconnectService} />)
      const row = screen.getByText('Streaming service').closest('[data-settings-tile]')
      expect(within(row).getByRole('img', { name: 'Spotify' })).toBeInTheDocument()
      expect(row).toHaveTextContent('Connected')
      expect(row).not.toHaveTextContent(/Spotify/)
      fireEvent.click(screen.getByRole('button', { name: /^streaming service/i }))
      expect(onDisconnectService).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
      expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /^streaming service/i }))
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
      await waitFor(() => expect(onDisconnectService).toHaveBeenCalled())
    })

    it('shows the Spotify logo in one colour, at least 70px wide (#493, Spotify design guidelines)', () => {
      render(<SettingsPage onLogout={vi.fn()} session={null} serviceConnected onDisconnectService={vi.fn()} />)
      const logo = screen.getByRole('img', { name: 'Spotify' })
      expect(parseInt(logo.style.width, 10)).toBeGreaterThanOrEqual(70)
      expect(logo.className).toMatch(/bg-text/)
    })

    it('has no row when the app gives no way to connect', () => {
      render(<SettingsPage onLogout={vi.fn()} session={null} />)
      expect(screen.queryByText('Streaming service')).toBeNull()
    })
  })

  it('has no Demo data section outside demo builds (#281)', () => {
    render(<SettingsPage onLogout={vi.fn()} session={null} />)
    expect(screen.queryByRole('heading', { name: 'Demo data' })).not.toBeInTheDocument()
  })

  it('calls onLogout when Log Out is clicked', () => {
    const onLogout = vi.fn()
    render(<SettingsPage onLogout={onLogout} session={fakeSession} />)
    fireEvent.click(screen.getByRole('button', { name: /log out/i }))
    expect(onLogout).toHaveBeenCalled()
  })

  it('shows delete account button', () => {
    render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
    expect(screen.getByRole('button', { name: /delete account/i })).toBeInTheDocument()
  })

  it('opens delete confirmation modal and requires typing DELETE', () => {
    render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
    fireEvent.click(screen.getByRole('button', { name: /delete account/i }))
    const confirm = screen.getByRole('button', { name: /permanently delete/i })
    expect(confirm).toBeDisabled()
    const input = screen.getByPlaceholderText(/DELETE/)
    fireEvent.change(input, { target: { value: 'delete' } })
    expect(confirm).toBeDisabled()
    fireEvent.change(input, { target: { value: 'DELETE' } })
    expect(confirm).not.toBeDisabled()
  })

  it('calls DELETE /auth/account and signs out on confirm', async () => {
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'ok' }) })
    const origLocation = window.location
    delete window.location
    window.location = { ...origLocation, reload: vi.fn(), assign: vi.fn() }

    render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
    fireEvent.click(screen.getByRole('button', { name: /delete account/i }))
    fireEvent.change(screen.getByPlaceholderText(/DELETE/), { target: { value: 'DELETE' } })
    fireEvent.click(screen.getByRole('button', { name: /permanently delete/i }))

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    const [url, opts] = fetch.mock.calls[0]
    expect(url).toContain('/auth/account')
    expect(opts.method).toBe('DELETE')
    expect(opts.headers.Authorization).toBe('Bearer supabase-jwt')
    await waitFor(() => expect(signOut).toHaveBeenCalled())

    window.location = origLocation
  })

  it('shows error when delete request fails', async () => {
    fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ detail: 'Server error' }) })
    render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
    fireEvent.click(screen.getByRole('button', { name: /delete account/i }))
    fireEvent.change(screen.getByPlaceholderText(/DELETE/), { target: { value: 'DELETE' } })
    fireEvent.click(screen.getByRole('button', { name: /permanently delete/i }))

    await waitFor(() => expect(screen.getByText(/server error/i)).toBeInTheDocument())
    expect(signOut).not.toHaveBeenCalled()
  })

  describe('Export library (#442)', () => {
    const jsonBlob = () => new Blob(['{}'], { type: 'application/json' })
    const albums = [{ service_id: 'a' }, { service_id: 'b' }, { service_id: 'c' }]
    const collections = [{ id: 't1', name: 'Jazz' }, { id: 't2', name: 'Road' }]
    const openSheet = (props = {}) => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} albums={albums} collections={collections} {...props} />)
      fireEvent.click(screen.getByRole('button', { name: /export library/i }))
      return screen.getByRole('dialog', { name: 'Export library' })
    }
    let anchorClick
    beforeEach(() => {
      anchorClick = vi.fn()
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:x')
      globalThis.URL.revokeObjectURL = vi.fn()
      const orig = document.createElement.bind(document)
      vi.spyOn(document, 'createElement').mockImplementation(tag => {
        const el = orig(tag)
        if (tag === 'a') el.click = anchorClick
        return el
      })
    })
    afterEach(() => {
      document.createElement.mockRestore()
      delete navigator.share
      delete navigator.canShare
    })

    it('says what it exports on the row', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByText('Albums and tags as JSON')).toBeInTheDocument()
    })

    it('opens a sheet that says what will be exported, and prepares the file', async () => {
      fetch.mockResolvedValueOnce({ ok: true, blob: async () => jsonBlob() })
      const dialog = openSheet()
      expect(dialog).toHaveTextContent('3 albums')
      expect(dialog).toHaveTextContent('2 tags')
      expect(dialog).toHaveTextContent(/json/i)
      expect(dialog).not.toHaveTextContent(/zip|csv/i)
      const [url, opts] = fetch.mock.calls[0]
      expect(url).toContain('/export')
      expect(opts.headers.Authorization).toBe('Bearer supabase-jwt')
      expect(anchorClick).not.toHaveBeenCalled()
    })

    it('shows the file is being prepared until it is ready', async () => {
      let resolve
      fetch.mockReturnValueOnce(new Promise(r => { resolve = r }))
      const dialog = openSheet()
      expect(within(dialog).getByRole('button', { name: /preparing/i })).toBeDisabled()
      resolve({ ok: true, blob: async () => jsonBlob() })
      await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Download' })).not.toBeDisabled())
    })

    it('downloads a dated .json file on desktop, keeping the blob alive until the download starts', async () => {
      fetch.mockResolvedValueOnce({ ok: true, blob: async () => jsonBlob() })
      const dialog = openSheet()
      const btn = await within(dialog).findByRole('button', { name: 'Download' })
      await waitFor(() => expect(btn).not.toBeDisabled())
      fireEvent.click(btn)
      expect(anchorClick).toHaveBeenCalledTimes(1)
      const a = anchorClick.mock.contexts?.[0]
      if (a) expect(a.download).toMatch(/^bummer-library-\d{4}-\d{2}-\d{2}\.json$/)
      // Revoking at once cancels the download in Safari.
      expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    })

    it('shows the error and retries', async () => {
      fetch.mockResolvedValueOnce({ ok: false })
      const dialog = openSheet()
      await waitFor(() => expect(dialog).toHaveTextContent(/couldn.t prepare/i))
      fetch.mockResolvedValueOnce({ ok: true, blob: async () => jsonBlob() })
      fireEvent.click(within(dialog).getByRole('button', { name: /try again/i }))
      await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Download' })).not.toBeDisabled())
      expect(fetch).toHaveBeenCalledTimes(2)
    })

    describe('on a phone', () => {
      let restore
      beforeEach(() => { restore = asPhone() })
      afterEach(() => restore())

      it('hands the file to the share sheet (Save to Files) from the tap', async () => {
        navigator.canShare = vi.fn(() => true)
        navigator.share = vi.fn().mockResolvedValue(undefined)
        fetch.mockResolvedValueOnce({ ok: true, blob: async () => jsonBlob() })
        const dialog = openSheet()
        const btn = await within(dialog).findByRole('button', { name: 'Save' })
        await waitFor(() => expect(btn).not.toBeDisabled())
        fireEvent.click(btn)
        expect(navigator.share).toHaveBeenCalledTimes(1)
        const { files } = navigator.share.mock.calls[0][0]
        expect(files[0].name).toMatch(/^bummer-library-\d{4}-\d{2}-\d{2}\.json$/)
        expect(files[0].type).toBe('application/json')
        expect(anchorClick).not.toHaveBeenCalled()
      })

      it('shares the file as plain text where JSON files cannot be shared', async () => {
        navigator.canShare = vi.fn(({ files }) => files[0].type === 'text/plain')
        navigator.share = vi.fn().mockResolvedValue(undefined)
        fetch.mockResolvedValueOnce({ ok: true, blob: async () => jsonBlob() })
        const dialog = openSheet()
        const btn = await within(dialog).findByRole('button', { name: 'Save' })
        await waitFor(() => expect(btn).not.toBeDisabled())
        fireEvent.click(btn)
        const { files } = navigator.share.mock.calls[0][0]
        expect(files[0].type).toBe('text/plain')
        expect(files[0].name).toMatch(/\.json$/)
      })

      it('stays open, without an error, when the share sheet is dismissed', async () => {
        navigator.canShare = vi.fn(() => true)
        navigator.share = vi.fn().mockRejectedValue(Object.assign(new Error('cancel'), { name: 'AbortError' }))
        fetch.mockResolvedValueOnce({ ok: true, blob: async () => jsonBlob() })
        const dialog = openSheet()
        const btn = await within(dialog).findByRole('button', { name: 'Save' })
        await waitFor(() => expect(btn).not.toBeDisabled())
        fireEvent.click(btn)
        await waitFor(() => expect(navigator.share).toHaveBeenCalled())
        expect(screen.getByRole('dialog', { name: 'Export library' })).not.toHaveTextContent(/couldn.t/i)
      })

      it('falls back to a download where files cannot be shared', async () => {
        fetch.mockResolvedValueOnce({ ok: true, blob: async () => jsonBlob() })
        const dialog = openSheet()
        const btn = await within(dialog).findByRole('button', { name: 'Download' })
        await waitFor(() => expect(btn).not.toBeDisabled())
        fireEvent.click(btn)
        expect(anchorClick).toHaveBeenCalledTimes(1)
      })
    })
  })

  describe('footer, install and dialog', () => {
    it('shows no build label (#493)', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.queryByText(/development build|^Bummer · /)).not.toBeInTheDocument()
      expect(screen.queryByTestId('settings-version')).toBeNull()
    })

    it('the delete dialog title is plain sentence case, not display caps', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /delete account/i }))
      const title = screen.getByRole('heading', { name: 'Delete account?' })
      expect(title.className).not.toMatch(/font-display|uppercase/)
      expect(screen.getByRole('dialog', { name: 'Delete account?' })).toBeInTheDocument()
    })
  })

  // #273: a cover header with library counts, then big display-type rows
  // with amber icons (Alex picked mockup B with C's icons and colour).
  describe('layout (#273)', () => {
    const albums = [
      { service_id: 'old', name: 'Old', image_url: 'old.jpg', added_at: '2020-01-01T00:00:00Z' },
      { service_id: 'new', name: 'New', image_url: 'new.jpg', added_at: '2026-12-01T00:00:00Z' },
      { service_id: 'mid', name: 'Mid', image_url: 'mid.jpg', added_at: '2024-06-01T00:00:00Z' },
    ]
    const collections = [{ id: 't1' }, { id: 't2' }]
    const page = (props = {}) => render(
      <SettingsPage onLogout={vi.fn()} session={{ ...fakeSession, user: { email: 'alex@example.com' } }}
        albums={albums} collections={collections} {...props} />,
    )

    beforeEach(() => {})

    it('shows only the album count in the header (#474)', () => {
      page()
      const header = screen.getByTestId('settings-header')
      expect(header).toHaveTextContent('3Albums')
      expect(header).not.toHaveTextContent(/Tags/)
      expect(header).not.toHaveTextContent(/Folders/)
    })

    it('shows who is signed in in the header', () => {
      page()
      expect(screen.getByTestId('settings-header')).toHaveTextContent('alex@example.com')
    })

    it('lays the newest added covers behind the header', () => {
      page()
      const imgs = [...screen.getByTestId('settings-header').querySelectorAll('img')]
      expect(imgs.map(i => i.getAttribute('src'))).toEqual(['new.jpg', 'mid.jpg', 'old.jpg'])
      imgs.forEach(i => expect(i).toHaveAttribute('alt', ''))
    })

    it('has no covers in the header before the library has loaded', () => {
      page({ albums: [] })
      expect(screen.getByTestId('settings-header').querySelector('img')).toBeNull()
      expect(screen.getByTestId('settings-header')).toHaveTextContent('0Albums')
    })

    it('shows each item as a tile: amber icon on top, name in the display font below (#493)', () => {
      page()
      const tile = screen.getByRole('button', { name: 'Export library' })
      expect(tile).toHaveAttribute('data-settings-tile')
      expect(tile.querySelector('[data-settings-title]').className).toMatch(/font-display/)
      expect(tile.querySelector('[data-settings-icon]').className).toMatch(/text-accent/)
      expect(tile.firstElementChild).toHaveAttribute('data-settings-icon')
    })

    it('has no section headings', () => {
      page()
      expect(screen.queryByRole('heading', { name: 'Account' })).not.toBeInTheDocument()
    })

    it('groups the tiles: service and export; tour, notes, how it works, feedback; log out and delete account (#493)', () => {
      page({ onStartTour: vi.fn(), serviceConnected: false, onConnectService: vi.fn() })
      const groups = screen.getAllByTestId('settings-group')
      const names = groups.map(g => [...g.querySelectorAll('[data-settings-title]')].map(t => t.textContent))
      expect(names).toEqual([
        ['Streaming service', 'Export library'],
        ['Take the tour', 'Release notes', 'How it works', 'Send feedback'],
        ['Log out', 'Delete account'],
      ])
    })

    it('starts every headline at the same spot: right under the icon, not pushed to the bottom (#493)', () => {
      page({ onStartTour: vi.fn() })
      for (const tile of document.querySelectorAll('[data-settings-tile]')) {
        expect(tile.className).not.toMatch(/justify-between/)
        expect(tile.children[0]).toHaveAttribute('data-settings-icon')
        expect(tile.children[1].querySelector('[data-settings-title]')).not.toBeNull()
        expect(tile.children[1].firstElementChild).toHaveAttribute('data-settings-title')
      }
    })

    it('rounds the tiles (#493)', () => {
      page()
      for (const tile of document.querySelectorAll('[data-settings-tile]')) expect(tile.className).toMatch(/rounded-xl/)
    })

    it('has no Install tile, on phone or desktop: the browser offers installing itself (#493)', () => {
      const original = navigator.userAgent
      Object.defineProperty(navigator, 'userAgent', { value: 'iPhone', configurable: true })
      const restore = asPhone()
      const e = new Event('beforeinstallprompt', { cancelable: true })
      window.dispatchEvent(e)
      page()
      expect(screen.queryByText(/install bummer|home screen/i)).not.toBeInTheDocument()
      restore()
      Object.defineProperty(navigator, 'userAgent', { value: original, configurable: true })
    })

    it('makes Delete account a tile', () => {
      page()
      expect(screen.getByRole('button', { name: /delete account/i })).toHaveAttribute('data-settings-tile')
    })

    it('stretches the groups to fill the screen, each by its number of tile rows (#493)', () => {
      page({ onStartTour: vi.fn(), serviceConnected: false, onConnectService: vi.fn() })
      expect(screen.getByTestId('settings-page').className).toMatch(/min-h-full/)
      expect(screen.getByTestId('settings-tiles').className).toMatch(/flex-1/)
      const groups = screen.getAllByTestId('settings-group')
      expect(groups.map(g => g.style.flexGrow)).toEqual(['1', '1', '1'])
      groups.forEach(g => expect(g.style.gridTemplateRows).toMatch(/repeat\(\d, minmax\(0px?, 1fr\)\)|repeat\(\d, 1fr\)/))
    })

    it('puts each group in its own rounded panel, tiles a shade lighter inside (#493)', () => {
      page()
      for (const g of screen.getAllByTestId('settings-group')) {
        expect(g.className).toMatch(/rounded-2xl/)
        expect(g.className).toMatch(/bg-surface(\s|$)/)
        g.querySelectorAll('[data-settings-tile]').forEach(t => expect(t.className).toMatch(/bg-surface-2/))
      }
    })

    it('marks the tour row for the walkthrough', () => {
      page({ onStartTour: vi.fn() })
      expect(screen.getByRole('button', { name: /take the tour/i }).closest('[data-tour="help"]')).not.toBeNull()
    })
  })

  describe('phone', () => {
    let restore
    beforeEach(() => { restore = asPhone() })
    afterEach(() => restore())

    it('keeps tiles short enough for one iPhone screen: one-line subtitles (#493)', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} onStartTour={vi.fn()} />)
      const tile = screen.getByRole('button', { name: 'Take the tour' })
      expect(tile.className).not.toMatch(/min-h-\[/)
      expect(tile.querySelector('.line-clamp-1')).not.toBeNull()
    })

    it('gives the four-tile group twice the height of the two-tile groups (#493)', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} onStartTour={vi.fn()} serviceConnected={false} onConnectService={vi.fn()} />)
      expect(screen.getAllByTestId('settings-group').map(g => g.style.flexGrow)).toEqual(['1', '2', '1'])
    })

    it('tiles sit two to a row, and the whole tile is the tap (#493)', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      screen.getAllByTestId('settings-group').forEach(g => expect(g.className).toMatch(/grid-cols-2/))
      expect(screen.getByRole('button', { name: /export library/i })).toHaveAttribute('data-settings-tile')
    })
  })

  describe('desktop', () => {
    beforeEach(() => {})

    it('lays tiles out four to a row (#493)', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      screen.getAllByTestId('settings-group').forEach(g => expect(g.className).toMatch(/grid-cols-4/))
    })

    it('is left-aligned, not a centered column', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByTestId('settings-page').className).not.toMatch(/mx-auto/)
    })

    it('makes the whole tile the button, named by the item, with no separate small button (#493)', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      const exp = screen.getByRole('button', { name: 'Export library' })
      expect(exp).toHaveAttribute('data-settings-tile')
      expect(exp).toHaveTextContent('Export library')
      expect(screen.getByRole('button', { name: 'Log out' })).toHaveAttribute('data-settings-tile')
      expect(screen.getByRole('button', { name: /send feedback/i })).toHaveAttribute('data-settings-tile')
      expect(screen.queryByRole('button', { name: /^export$/i })).toBeNull()
    })
  })


  it('opens How it works from its row (#446)', async () => {
    render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
    expect(screen.queryByRole('dialog', { name: /how it works/i })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /how it works/i }))
    const dialog = await screen.findByRole('dialog', { name: /how it works/i })
    expect(dialog).toHaveTextContent(/what counts as a play/i)
    expect(fetch).not.toHaveBeenCalled()
  })

  describe('release notes (#382)', () => {
    const RELEASES = [
      { version: 'v1.3.0', date: '2026-12-20T18:00:00Z', new: ['Rotation levels'], improved: ['Tags tab'], fixed: ['Mini player stutter'] },
      { version: 'v1.2.1', date: '2026-12-18T23:15:00Z', new: [], improved: ['New landing page'], fixed: [] },
    ]

    const ROADMAP = [
      { label: 'Next', title: 'Tags and discovery', items: ['Tags section', 'Search for albums'] },
      { label: 'After', title: 'Apple Music', items: ['Apple Music compatibility'] },
    ]

    function answerReleases(releases = RELEASES, roadmap = ROADMAP, beta = null) {
      fetch.mockImplementation(async url => (String(url).endsWith('/release-notes')
        ? { ok: true, json: async () => ({ releases, roadmap, beta }) }
        : { ok: false, status: 404, json: async () => ({}) }))
    }

    afterEach(() => fetch.mockReset())

    it('loads nothing until Release notes is opened', () => {
      answerReleases()
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(fetch).not.toHaveBeenCalled()
    })

    it('opens every release with its new and fixed items, and closes', async () => {
      answerReleases()
      const restore = asPhone()
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /release notes/i }))
      const dialog = await screen.findByRole('dialog', { name: /release notes/i })
      await waitFor(() => expect(dialog).toHaveTextContent('v1.3.0'))
      expect(dialog).toHaveTextContent('v1.2.1')
      expect(dialog).toHaveTextContent('Rotation levels')
      expect(dialog).toHaveTextContent('Improved')
      expect(dialog).toHaveTextContent('Tags tab')
      expect(dialog).toHaveTextContent('Mini player stutter')
      expect(dialog).toHaveTextContent('New landing page')
      expect(dialog).toHaveTextContent('Latest')
      // Phone: the app's bottom sheet, which slides out before closing.
      expect(screen.getByTestId('sheet-grabber')).toBeInTheDocument()
      fireEvent.keyDown(document, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog', { name: /release notes/i })).not.toBeInTheDocument())
      restore()
    })

    async function openNotes() {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /release notes/i }))
      const dialog = await screen.findByRole('dialog', { name: /release notes/i })
      await waitFor(() => expect(dialog).toHaveTextContent('v1.3.0'))
      return dialog
    }

    const pane = (dialog, id) => dialog.querySelector(`[data-tab="${id}"]`)
    const BETA = { date: '2026-12-27T19:50:00Z', new: ['Album plays'], improved: [], fixed: ['Tag sheet scroll'] }

    it('has Prod, Beta and Roadmap tabs, opening on Prod (#458)', async () => {
      answerReleases(RELEASES, ROADMAP, BETA)
      const dialog = await openNotes()
      const tabs = within(dialog).getAllByRole('tab')
      expect(tabs.map(t => t.textContent)).toEqual(['Prod', 'Beta', 'Roadmap'])
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
      expect(pane(dialog, 'prod')).toHaveTextContent('Latest')
      expect(pane(dialog, 'prod')).not.toHaveAttribute('aria-hidden')
      expect(pane(dialog, 'beta')).toHaveAttribute('aria-hidden', 'true')
      expect(pane(dialog, 'roadmap')).toHaveAttribute('aria-hidden', 'true')

      fireEvent.click(tabs[1])
      expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
      expect(pane(dialog, 'beta')).not.toHaveAttribute('aria-hidden')
      expect(pane(dialog, 'beta')).toHaveTextContent('Album plays')
      expect(pane(dialog, 'beta')).toHaveTextContent('Tag sheet scroll')
      expect(pane(dialog, 'beta')).not.toHaveTextContent('v1.3.0')

      fireEvent.click(tabs[2])
      expect(pane(dialog, 'roadmap')).not.toHaveAttribute('aria-hidden')
      expect(pane(dialog, 'roadmap')).toHaveTextContent('Tags and discovery')
      expect(pane(dialog, 'roadmap')).toHaveTextContent('Search for albums')
      expect(pane(dialog, 'roadmap')).toHaveTextContent('Apple Music compatibility')
    })

    it('swipes between the tabs (#458)', async () => {
      answerReleases(RELEASES, ROADMAP, BETA)
      const restore = asPhone()
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 400 } })
      try {
        const dialog = await openNotes()
        const stack = pane(dialog, 'prod').parentElement
        expect(stack.className).toMatch(/snap-x/)
        stack.scrollLeft = 400
        fireEvent.scroll(stack)
        fireEvent(stack, new Event('scrollend'))
        await waitFor(() => expect(within(dialog).getByRole('tab', { name: 'Beta' })).toHaveAttribute('aria-selected', 'true'))
      } finally {
        delete HTMLElement.prototype.clientWidth
        restore()
      }
    })

    it('keeps one height on every tab (#458)', async () => {
      answerReleases(RELEASES, ROADMAP, BETA)
      const restore = asPhone()
      const dialog = await openNotes()
      // Phone: a sheet anchored from near the top to the bottom, not sized to its contents.
      expect(dialog.style.top).not.toBe('')
      expect(dialog.style.bottom).toBe('0px')
      restore()
    })

    it('keeps one height on every tab on desktop too (#458)', async () => {
      answerReleases(RELEASES, ROADMAP, BETA)
      const dialog = await openNotes()
      expect(within(dialog).getByTestId('release-notes-body').className).toMatch(/\bh-\[/)
    })

    it('keeps the Beta and Roadmap tabs when they are empty (#458)', async () => {
      answerReleases(RELEASES, [], null)
      const dialog = await openNotes()
      expect(pane(dialog, 'beta')).toHaveTextContent('Nothing on beta that prod doesn\'t have.')
      expect(pane(dialog, 'roadmap')).toHaveTextContent('Nothing planned yet.')
    })

    it('opens every release of the current major version and folds older majors', async () => {
      const many = ['v2.1.0', 'v2.0.0', 'v1.9.0', 'v1.8.0', 'v1.7.0', 'v1.6.0', 'v0.2.0'].map((version, i) => ({
        version, date: `2026-12-${20 - i}T00:00:00Z`, new: [], improved: [`Change in ${version}`], fixed: [],
      }))
      answerReleases(many, [])
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /release notes/i }))
      const dialog = await screen.findByRole('dialog', { name: /release notes/i })
      await waitFor(() => expect(dialog).toHaveTextContent('Change in v2.0.0'))
      expect(dialog).not.toHaveTextContent('Change in v1.9.0')
      expect(dialog).not.toHaveTextContent('Up next')
      const v1 = screen.getByRole('button', { name: /v1\.x/ })
      expect(v1).toHaveTextContent('4 releases')
      expect(v1).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(v1)
      expect(v1).toHaveAttribute('aria-expanded', 'true')
      expect(dialog).toHaveTextContent('Change in v1.9.0')
      expect(dialog).toHaveTextContent('Change in v1.6.0')
      expect(dialog).not.toHaveTextContent('Change in v0.2.0')
      expect(screen.getByRole('button', { name: /v0\.x/ })).toHaveTextContent('1 release')
    })

    it('opens all eight releases when they share a major version', async () => {
      const many = Array.from({ length: 8 }, (_, i) => ({
        version: `v1.${7 - i}.0`, date: `2026-12-${20 - i}T00:00:00Z`, new: [], improved: [`Change in v1.${7 - i}.0`], fixed: [],
      }))
      answerReleases(many, [])
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /release notes/i }))
      const dialog = await screen.findByRole('dialog', { name: /release notes/i })
      await waitFor(() => expect(dialog).toHaveTextContent('Change in v1.7.0'))
      expect(dialog).toHaveTextContent('Change in v1.0.0')
      expect(within(dialog).queryByRole('button', { expanded: false })).toBeNull()
    })

    it('closes on Escape', async () => {
      answerReleases()
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /release notes/i }))
      await screen.findByRole('dialog', { name: /release notes/i })
      fireEvent.keyDown(document, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog', { name: /release notes/i })).not.toBeInTheDocument())
    })

    it('closes with Done on desktop', async () => {
      answerReleases()
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /release notes/i }))
      await screen.findByRole('dialog', { name: /release notes/i })
      fireEvent.click(screen.getByRole('button', { name: /done/i }))
      await waitFor(() => expect(screen.queryByRole('dialog', { name: /release notes/i })).not.toBeInTheDocument())
    })

    it('stays quiet when the notes cannot load', async () => {
      fetch.mockRejectedValue(new Error('offline'))
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /release notes/i }))
      const dialog = await screen.findByRole('dialog', { name: /release notes/i })
      await waitFor(() => expect(dialog).toHaveTextContent(/couldn.t load/i))
    })
  })
})
