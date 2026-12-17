import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn().mockResolvedValue({ error: null }) }))
vi.mock('../supabaseClient', () => ({
  default: { auth: { signOut } },
}))

vi.stubGlobal('fetch', vi.fn())

import SettingsPage from './SettingsPage'

const fakeSession = { access_token: 'supabase-jwt' }

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has no Demo data section outside demo builds (#281)', () => {
    render(<SettingsPage onLogout={vi.fn()} session={null} />)
    expect(screen.queryByRole('heading', { name: 'Demo data' })).not.toBeInTheDocument()
  })

  it('shows install app section', () => {
    render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
    expect(screen.getByText(/install app/i)).toBeInTheDocument()
  })

  it('shows iOS instructions when user agent contains iPhone', () => {
    const original = navigator.userAgent
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone', configurable: true })
    render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
    expect(screen.getByText(/add to home screen/i)).toBeInTheDocument()
    Object.defineProperty(navigator, 'userAgent', { value: original, configurable: true })
  })

  it('shows Chrome instructions when user agent contains Chrome', () => {
    const original = navigator.userAgent
    Object.defineProperty(navigator, 'userAgent', { value: 'Chrome/100', configurable: true })
    render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
    expect(screen.getByText(/install.*address bar/i)).toBeInTheDocument()
    Object.defineProperty(navigator, 'userAgent', { value: original, configurable: true })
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

  // #314: a grouped settings list, like iOS Settings, not underlined caps
  // headers over full-width grey boxes.
  describe('grouped list (#314)', () => {
    it('section headings are plain sentence-case labels with no rule under them', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      const h = screen.getByRole('heading', { name: 'Account' })
      expect(h.className).not.toMatch(/\buppercase\b|border-b|tracking-\[/)
    })

    it('puts each section\'s rows in one rounded group', () => {
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      const group = screen.getByRole('button', { name: /log out/i }).closest('[data-settings-group]')
      expect(group).not.toBeNull()
      expect(group).toContainElement(screen.getByRole('button', { name: /delete account/i }))
    })

    it('shows who is signed in', () => {
      render(<SettingsPage onLogout={vi.fn()} session={{ ...fakeSession, user: { email: 'alex@example.com' } }} />)
      expect(screen.getByText('alex@example.com')).toBeInTheDocument()
    })

    it('hides the install section when already running as an installed app', () => {
      const orig = window.matchMedia
      window.matchMedia = vi.fn(q => ({ matches: q.includes('standalone'), media: q, addEventListener() {}, removeEventListener() {} }))
      render(<SettingsPage onLogout={vi.fn()} session={fakeSession} />)
      expect(screen.queryByText(/install app/i)).not.toBeInTheDocument()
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
})
