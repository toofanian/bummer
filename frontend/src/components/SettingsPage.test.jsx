import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn().mockResolvedValue({ error: null }) }))
vi.mock('../supabaseClient', () => ({
  default: { auth: { signOut } },
}))

vi.stubGlobal('fetch', vi.fn())

import SettingsPage from './SettingsPage'
import { listenForInstallPrompt, resetInstallPromptForTests } from '../lib/installPrompt'

const fakeSession = { access_token: 'supabase-jwt' }

// Phone layout: useIsMobile's (max-width) query matches.
function asPhone() {
  const orig = window.matchMedia
  window.matchMedia = vi.fn(q => ({ matches: q.includes('max-width'), media: q, addEventListener() {}, removeEventListener() {} }))
  return () => { window.matchMedia = orig }
}

function offerInstall() {
  const e = new Event('beforeinstallprompt', { cancelable: true })
  e.prompt = vi.fn().mockResolvedValue(undefined)
  window.dispatchEvent(e)
  return e
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has no Demo data section outside demo builds (#281)', () => {
    render(<SettingsPage onLogout={vi.fn()} session={null} />)
    expect(screen.queryByRole('heading', { name: 'Demo data' })).not.toBeInTheDocument()
  })

  it('has a GitHub Discussions link for feedback', () => {
    render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
    const link = screen.getByRole('link', { name: /send feedback/i })
    expect(link).toHaveAttribute('href', 'https://github.com/toofanian/bummer/discussions')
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

  describe('Download Export', () => {
    it('renders export button', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByRole('button', { name: /export library/i })).toBeInTheDocument()
    })

    it('renders export description', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByText(/albums and tags as csv and json/i)).toBeInTheDocument()
    })

    it('calls GET /export and triggers download on click', async () => {
      const blobUrl = 'blob:http://localhost/fake'
      const revokeObjectURL = vi.fn()
      const createObjectURL = vi.fn(() => blobUrl)
      globalThis.URL.createObjectURL = createObjectURL
      globalThis.URL.revokeObjectURL = revokeObjectURL

      const fakeBlob = new Blob(['zip-data'])
      fetch.mockResolvedValueOnce({ ok: true, blob: async () => fakeBlob })

      const clickSpy = vi.fn()
      const origCreateElement = document.createElement.bind(document)
      vi.spyOn(document, 'createElement').mockImplementation((tag) => {
        const el = origCreateElement(tag)
        if (tag === 'a') el.click = clickSpy
        return el
      })

      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /export library/i }))

      await waitFor(() => expect(fetch).toHaveBeenCalled())
      const [url, opts] = fetch.mock.calls[0]
      expect(url).toContain('/export')
      expect(opts.headers.Authorization).toBe('Bearer supabase-jwt')

      await waitFor(() => expect(clickSpy).toHaveBeenCalled())
      expect(createObjectURL).toHaveBeenCalledWith(fakeBlob)
      expect(revokeObjectURL).toHaveBeenCalledWith(blobUrl)

      document.createElement.mockRestore()
    })

    it('shows loading state while downloading', async () => {
      let resolveFetch
      fetch.mockReturnValueOnce(new Promise((r) => { resolveFetch = r }))

      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /export library/i }))

      await waitFor(() => expect(screen.getByRole('button', { name: /export library/i })).toBeDisabled())
      expect(screen.getByRole('button', { name: /export library/i })).toHaveAttribute('aria-busy', 'true')

      resolveFetch({ ok: true, blob: async () => new Blob(['x']) })
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:x')
      globalThis.URL.revokeObjectURL = vi.fn()
      await waitFor(() => expect(screen.getByRole('button', { name: /export library/i })).not.toBeDisabled())
    })

    it('shows error when export fails', async () => {
      fetch.mockResolvedValueOnce({ ok: false })

      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /export library/i }))

      await waitFor(() => expect(screen.getByText('Export failed.')).toBeInTheDocument())
    })
  })

  describe('footer, install and dialog', () => {
    it('hides the install section when already running as an installed app', () => {
      const orig = window.matchMedia
      window.matchMedia = vi.fn(q => ({ matches: q.includes('standalone'), media: q, addEventListener() {}, removeEventListener() {} }))
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.queryByText(/install bummer|home screen/i)).not.toBeInTheDocument()
      window.matchMedia = orig
    })

    it('labels the build in a small footer instead of a bare hash', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByTestId('settings-version').textContent).toMatch(/^Bummer · /)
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
    const folders = [{ id: 'f1' }]
    const page = (props = {}) => render(
      <SettingsPage onLogout={vi.fn()} session={{ ...fakeSession, user: { email: 'alex@example.com' } }}
        albums={albums} collections={collections} folders={folders} {...props} />,
    )

    beforeEach(() => resetInstallPromptForTests())

    it('shows album, tag and folder counts in the header', () => {
      page()
      const header = screen.getByTestId('settings-header')
      expect(header).toHaveTextContent('3Albums')
      expect(header).toHaveTextContent('2Tags')
      expect(header).toHaveTextContent('1Folders')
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

    it('names rows in the display font with an amber icon', () => {
      page()
      const row = screen.getByRole('button', { name: 'Export library' }).closest('[data-settings-row]')
      expect(row.querySelector('[data-settings-title]').className).toMatch(/font-display/)
      expect(row.querySelector('[data-settings-icon]').className).toMatch(/text-accent/)
    })

    it('has no section headings or rounded groups', () => {
      page()
      expect(screen.queryByRole('heading', { name: 'Account' })).not.toBeInTheDocument()
      expect(document.querySelector('[data-settings-group]')).toBeNull()
    })

    it('puts Delete account in the footer beside the build label', () => {
      page()
      const footer = screen.getByTestId('settings-footer')
      expect(footer).toContainElement(screen.getByTestId('settings-version'))
      expect(footer).toContainElement(screen.getByRole('button', { name: /delete account/i }))
    })

    it('marks the tour row for the walkthrough', () => {
      page({ onStartTour: vi.fn() })
      expect(screen.getByRole('button', { name: /take the tour/i }).closest('[data-tour="help"]')).not.toBeNull()
    })
  })

  describe('phone', () => {
    let restore
    beforeEach(() => { restore = asPhone(); resetInstallPromptForTests() })
    afterEach(() => restore())

    it('shows install instructions when the browser has no install prompt', () => {
      const original = navigator.userAgent
      Object.defineProperty(navigator, 'userAgent', { value: 'iPhone', configurable: true })
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByText('Install Bummer')).toBeInTheDocument()
      expect(screen.getByText(/add to home screen\./i)).toBeInTheDocument()
      Object.defineProperty(navigator, 'userAgent', { value: original, configurable: true })
    })

    it('offers the browser install prompt instead of instructions when there is one', () => {
      listenForInstallPrompt()
      const e = offerInstall()
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.queryByText(/address bar|add to home screen\./i)).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Install app' }))
      expect(e.prompt).toHaveBeenCalled()
    })

    it('rows are one column, and the whole row is the tap', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByTestId('settings-rows').className).not.toMatch(/grid-cols-2/)
      const btn = screen.getByRole('button', { name: /export library/i })
      expect(btn).toHaveAttribute('data-settings-row')
    })
  })

  describe('desktop', () => {
    beforeEach(() => resetInstallPromptForTests())

    it('lays rows out in two columns', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByTestId('settings-rows').className).toMatch(/grid-cols-2/)
    })

    it('is left-aligned, not a centered column', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByTestId('settings-page').className).not.toMatch(/mx-auto/)
    })

    it('gives each action a real button with a short label', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByRole('button', { name: 'Export library' })).toHaveTextContent(/^Export$/)
      expect(screen.getByRole('button', { name: 'Log out' })).toHaveTextContent(/^Log out$/)
      expect(screen.getByRole('link', { name: 'Send feedback' })).toHaveTextContent(/Open/)
    })

    it('has no install row when the browser offers no install prompt', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.queryByText(/install bummer|address bar|home screen/i)).not.toBeInTheDocument()
    })

    it('offers an Install button that opens the browser prompt', () => {
      listenForInstallPrompt()
      const e = offerInstall()
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByText('Install Bummer')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Install app' }))
      expect(e.prompt).toHaveBeenCalled()
    })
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

    function answerReleases(releases = RELEASES, roadmap = ROADMAP) {
      fetch.mockImplementation(async url => (String(url).endsWith('/release-notes')
        ? { ok: true, json: async () => ({ releases, roadmap }) }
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

    it('shows what is coming above the releases', async () => {
      answerReleases()
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      fireEvent.click(screen.getByRole('button', { name: /release notes/i }))
      const dialog = await screen.findByRole('dialog', { name: /release notes/i })
      await waitFor(() => expect(dialog).toHaveTextContent('Tags and discovery'))
      expect(dialog).toHaveTextContent('Up next')
      expect(dialog).toHaveTextContent('Search for albums')
      expect(dialog).toHaveTextContent('Apple Music compatibility')
      const text = dialog.textContent
      expect(text.indexOf('Tags and discovery')).toBeLessThan(text.indexOf('v1.3.0'))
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

    it('has a View button on desktop', async () => {
      answerReleases()
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.getByRole('button', { name: /release notes/i })).toHaveTextContent('View')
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

describe('SettingsPage connected apps (#453)', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('has no Connected apps row while the feature is off', () => {
    render(<SettingsPage onLogout={vi.fn()} session={null} />)
    expect(screen.queryByText('Connected apps')).not.toBeInTheDocument()
  })

  it('shows the row when the build switches it on', () => {
    vi.stubEnv('VITE_MCP_ENABLED', 'true')
    render(<SettingsPage onLogout={vi.fn()} session={null} />)
    expect(screen.getByText('Connected apps')).toBeInTheDocument()
  })
})
