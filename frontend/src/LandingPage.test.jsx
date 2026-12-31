import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import LandingPage from './LandingPage.jsx'
import { SCREENS } from './landing/screens.js'

const APP_URL = 'https://app.thedeathofshuffle.com'

describe('LandingPage (#368)', () => {
  it('has one h1 and the sections in order', () => {
    render(<LandingPage />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    const ids = [...document.querySelectorAll('main section[id]')].map(s => s.id)
    expect(ids).toEqual(['tour', 'start', 'faq'])
  })

  it('links every "Open Bummer" button to the app', () => {
    render(<LandingPage />)
    const links = screen.getAllByRole('link', { name: /open bummer/i })
    expect(links.length).toBeGreaterThanOrEqual(2)
    for (const a of links) expect(a).toHaveAttribute('href', APP_URL)
  })

  it('nav links jump to sections on the page, then to the release notes page', () => {
    render(<LandingPage />)
    const nav = screen.getByRole('navigation', { name: /sections/i })
    const hrefs = within(nav).getAllByRole('link').map(a => a.getAttribute('href'))
    expect(hrefs).toEqual(['#tour', '#start', '/releases'])
    for (const h of hrefs.filter(h => h.startsWith('#'))) expect(document.querySelector(h)).not.toBeNull()
  })

  it('links the release notes page from the footer', () => {
    render(<LandingPage />)
    const footer = screen.getByRole('navigation', { name: /links/i })
    expect(within(footer).getByRole('link', { name: /release notes/i })).toHaveAttribute('href', '/releases')
  })

  it('opens the FAQ by saying Bummer is not a streaming service', () => {
    render(<LandingPage />)
    const first = document.querySelector('.lp-faq details')
    expect(first.querySelector('summary')).toHaveTextContent('Is Bummer a streaming service?')
    expect(first.querySelector('p')).toHaveTextContent('No. Bummer uses your streaming service to play your music.')
  })

  it('sizes phone screens inside the bezel, so screenshots are not cropped (#468)', () => {
    const css = readFileSync(resolve(__dirname, 'landing.css'), 'utf8')
    const rule = css.match(/\.lp-frame--phone \{[^}]*\}/)[0]
    expect(rule).toMatch(/box-sizing:\s*content-box/)
  })

  it('has no backlog link in the footer', () => {
    render(<LandingPage />)
    const footer = screen.getByRole('navigation', { name: /links/i })
    expect(within(footer).queryByRole('link', { name: /backlog/i })).toBeNull()
  })

  it('heads the tour with an album-first title, not a generic one', () => {
    render(<LandingPage />)
    const tour = screen.getByRole('region', { name: 'Built around the album.' })
    expect(tour.id).toBe('tour')
    expect(within(tour).getByRole('heading', { level: 2 })).toHaveTextContent('Built around the album.')
    expect(tour).not.toHaveTextContent(/the main screens/i)
  })

  it('renders one slot per screenshot, each pointing at its file', () => {
    render(<LandingPage />)
    for (const s of SCREENS) {
      const slot = document.querySelector(`[data-screen="${s.id}"]`)
      expect(slot, s.id).not.toBeNull()
      const img = slot.querySelector('img')
      expect(img).toHaveAttribute('src', `/screenshots/landing/${s.file}`)
      expect(img).toHaveAttribute('alt', s.alt)
    }
  })

  it('shows a labelled placeholder when a screenshot file is missing', () => {
    render(<LandingPage />)
    const s = SCREENS[0]
    const slot = document.querySelector(`[data-screen="${s.id}"]`)
    fireEvent.error(slot.querySelector('img'))
    expect(slot.querySelector('img')).toBeNull()
    expect(slot).toHaveTextContent(s.file)
    expect(slot).toHaveTextContent(`${s.width}×${s.height}`)
  })

  it('plays a slot as a muted looping clip when its file is a video', () => {
    render(<LandingPage screens={[{ ...SCREENS[0], file: 'home.mp4' }, ...SCREENS.slice(1)]} />)
    const video = document.querySelector(`[data-screen="${SCREENS[0].id}"] video`)
    expect(video).toHaveAttribute('src', '/screenshots/landing/home.mp4')
    expect(video.muted).toBe(true)
    expect(video).toHaveAttribute('loop')
    expect(video).toHaveAttribute('playsinline')
  })

  it('shows the tour as a slideshow, one screen at a time', () => {
    render(<LandingPage />)
    const tour = document.querySelector('#tour')
    const tabs = within(tour).getAllByRole('tab')
    expect(tabs.map(t => t.textContent)).toEqual(['Home', 'Library', 'Tags', 'Digest'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    const visible = () => within(tour).getAllByRole('tabpanel').filter(p => !p.hasAttribute('inert'))
    expect(visible()).toHaveLength(1)
    expect(visible()[0].querySelector('[data-screen]:not([hidden])')).toHaveAttribute('data-screen', 'home-desktop')

    fireEvent.click(tabs[2])
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true')
    expect(visible()[0].querySelector('[data-screen]:not([hidden])')).toHaveAttribute('data-screen', 'tags')
  })

  it('lays the slides side by side in a swipeable scroller, and the tabs follow a swipe', () => {
    render(<LandingPage />)
    const tour = document.querySelector('#tour')
    const panels = within(tour).getAllByRole('tabpanel')
    const track = panels[0].parentElement
    expect(track).toHaveClass('lp-show-track')
    for (const p of panels) expect(p.parentElement).toBe(track)
    // Off-screen slides stay out of reach of focus and screen readers.
    expect(panels.filter(p => !p.hasAttribute('inert'))).toHaveLength(1)

    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 400 })
    track.scrollLeft = 820
    fireEvent.scroll(track)
    const tabs = within(tour).getAllByRole('tab')
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true')
    expect(panels[2]).not.toHaveAttribute('inert')
    expect(panels[0]).toHaveAttribute('inert')
  })

  it('scrolls the track to the picked slide', () => {
    render(<LandingPage />)
    const tour = document.querySelector('#tour')
    const track = tour.querySelector('.lp-show-track')
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 400 })
    track.scrollTo = vi.fn()
    fireEvent.click(within(tour).getAllByRole('tab')[3])
    expect(track.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 1200 }))
  })

  it('steps the slideshow with next/previous buttons and arrow keys, wrapping around', () => {
    render(<LandingPage />)
    const tour = document.querySelector('#tour')
    const current = () => within(tour).getAllByRole('tabpanel').find(p => !p.hasAttribute('inert')).querySelector('[data-screen]:not([hidden])').dataset.screen
    fireEvent.click(within(tour).getByRole('button', { name: /previous/i }))
    expect(current()).toBe('digest')
    fireEvent.click(within(tour).getByRole('button', { name: /next/i }))
    expect(current()).toBe('home-desktop')
    fireEvent.keyDown(within(tour).getByRole('tablist'), { key: 'ArrowRight' })
    expect(current()).toBe('library')
    fireEvent.keyDown(within(tour).getByRole('tablist'), { key: 'ArrowLeft' })
    expect(current()).toBe('home-desktop')
  })

  it('switches every tour slide between mobile and desktop screens', () => {
    render(<LandingPage />)
    const tour = document.querySelector('#tour')
    const picker = within(tour.querySelector('.lp-show-bar')).getByRole('radiogroup', { name: 'Device' })
    const mobile = within(picker).getByRole('radio', { name: 'Mobile' })
    const desktop = within(picker).getByRole('radio', { name: 'Desktop' })
    const shown = () => within(tour).getAllByRole('tabpanel').map(p => p.querySelector('[data-screen]:not([hidden])').dataset.screen)
    expect(desktop).toHaveAttribute('aria-checked', 'true')
    expect(shown()).toEqual(['home-desktop', 'library', 'tags', 'digest'])
    fireEvent.click(mobile)
    expect(mobile).toHaveAttribute('aria-checked', 'true')
    expect(desktop).toHaveAttribute('aria-checked', 'false')
    expect(shown()).toEqual(['home', 'library-phone', 'tags-phone', 'digest-phone'])
  })

  it('slides only the screenshots; the text and switch sit outside the track and swap in place', () => {
    render(<LandingPage />)
    const tour = document.querySelector('#tour')
    const track = tour.querySelector('.lp-show-track')
    expect(track.querySelector('h3')).toBeNull()
    expect(track.querySelector('[role="radiogroup"]')).toBeNull()
    const text = tour.querySelector('.lp-show-text')
    expect(track.contains(text)).toBe(false)
    expect(text).toHaveTextContent('Four lists of your albums')
    expect(text).toHaveTextContent('1 / 4')

    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 400 })
    track.scrollLeft = 1200
    fireEvent.scroll(track)
    expect(text).toHaveTextContent('What changed in your library')
    expect(text).toHaveTextContent('4 / 4')

    const row = text.querySelector('.lp-slide-count-row')
    fireEvent.click(within(row).getByRole('radio', { name: 'Mobile' }))
    expect(within(tour.querySelector('.lp-show-bar')).getByRole('radio', { name: 'Mobile' })).toHaveAttribute('aria-checked', 'true')
    expect(within(tour).getAllByRole('tabpanel')[1].querySelector('[data-screen]:not([hidden])').dataset.screen).toBe('library-phone')
  })

  it('keeps the phone switch above the swipe area so taps reach it', () => {
    const css = readFileSync(resolve(__dirname, 'landing.css'), 'utf8')
    expect(css).toMatch(/\.lp-show-text\s*\{[^}]*position:\s*relative[^}]*z-index:\s*1/)
  })

  it('opens a tapped screenshot large, and closes it with the button or Escape', () => {
    render(<LandingPage />)
    const tour = document.querySelector('#tour')
    const panel = within(tour).getAllByRole('tabpanel')[0]
    fireEvent.click(within(panel).getByRole('button', { name: 'Enlarge screenshot' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelector('img').getAttribute('src')).toContain('home-desktop')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(within(panel).getByRole('button', { name: 'Enlarge screenshot' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('starts on mobile screens on a phone', () => {
    const original = window.matchMedia
    window.matchMedia = q => ({ matches: q.includes('max-width'), media: q, addEventListener() {}, removeEventListener() {} })
    try {
      render(<LandingPage />)
      const tour = document.querySelector('#tour')
      expect(within(tour.querySelector('.lp-show-bar')).getByRole('radio', { name: 'Mobile' })).toHaveAttribute('aria-checked', 'true')
      const first = within(tour).getAllByRole('tabpanel')[0]
      expect(first.querySelector('[data-screen]:not([hidden])').dataset.screen).toBe('home')
    } finally {
      window.matchMedia = original
    }
  })

  it('says Home brings up recent and related albums, and the Digest leads with adds and removals', () => {
    render(<LandingPage />)
    const tour = document.querySelector('#tour')
    const text = tour.querySelector('.lp-show-text')
    expect(text).toHaveTextContent(/recent/i)
    expect(text).toHaveTextContent(/related/i)
    expect(text).not.toHaveTextContent('Added, Played, Related and Lost.')
    fireEvent.click(within(tour).getByRole('tab', { name: 'Digest' }))
    expect(text).toHaveTextContent(/added and removed/i)
  })

  it('does not advance the slideshow on its own', () => {
    const src = readFileSync(resolve(__dirname, 'LandingPage.jsx'), 'utf8')
    expect(src).not.toMatch(/setInterval|setTimeout/)
  })

  it('folds the data commitments into one FAQ answer', () => {
    render(<LandingPage />)
    expect(screen.getByText(/what does bummer keep about me/i)).toBeInTheDocument()
    expect(screen.getByText(/no ads, no outside trackers/i)).toBeInTheDocument()
  })

  // Launch review (#514): the FAQ says what is really kept, export is JSON,
  // connecting Spotify needs a developer app, and no Spotify endorsement.
  it('the data answer is accurate: account, library copy, JSON export (#514)', () => {
    render(<LandingPage />)
    const text = document.body.textContent
    expect(text).not.toMatch(/Only what you add/)
    expect(text).not.toMatch(/CSV/)
    expect(text).toMatch(/copy of your library/i)
  })

  it('says playing needs a Spotify developer app, before setup (#514)', () => {
    render(<LandingPage />)
    expect(screen.getByText(/developer app/i)).toBeInTheDocument()
  })

  it('says Bummer is not affiliated with Spotify (#514)', () => {
    render(<LandingPage />)
    expect(screen.getByText(/not affiliated with Spotify/i)).toBeInTheDocument()
  })

  it('a streaming service is optional: only Google to start, a service brings your library and plays (#397)', () => {
    render(<LandingPage />)
    const start = document.getElementById('start')
    expect(within(start).getByText('You only need a Google account.')).toBeInTheDocument()
    expect(within(start).queryByText(/streaming account/)).toBeNull()
    expect(within(start).getByRole('heading', { name: 'Save albums' })).toBeInTheDocument()
    expect(screen.getByText('Do I need a streaming service?')).toBeInTheDocument()
    expect(screen.queryByText(/Your streaming library as/)).toBeNull()
  })

  it('has no scroll listeners or scroll-driven animation', () => {
    const src = readFileSync(resolve(__dirname, 'LandingPage.jsx'), 'utf8')
    const css = readFileSync(resolve(__dirname, 'landing.css'), 'utf8')
    expect(src).not.toMatch(/IntersectionObserver|addEventListener\(['"]scroll/)
    expect(css).not.toMatch(/animation-timeline|scroll-timeline|view-timeline/)
  })

  it('no longer uses the screenshot carousel', () => {
    const src = readFileSync(resolve(__dirname, 'LandingPage.jsx'), 'utf8')
    expect(src).not.toMatch(/splide/i)
  })
})

describe('Release notes page (#382)', () => {
  const RELEASES = [
    { version: 'v1.3.0', date: '2026-12-20T18:00:00Z', new: ['Rotation levels'], improved: ['Tags tab'], fixed: ['Mini player stutter'] },
    { version: 'v1.2.1', date: '2026-12-18T23:15:00Z', new: ['New landing page'], fixed: [] },
  ]
  const ROADMAP = [{ label: 'Next', title: 'Tags and discovery', items: ['Tags section'] }]
  const fetchOk = (releases = RELEASES, roadmap = ROADMAP, beta = null) => vi.fn().mockResolvedValue({ ok: true, json: async () => ({ releases, roadmap, beta }) })

  afterEach(() => vi.unstubAllGlobals())

  it('lists every release with its new and fixed items', async () => {
    const fetchFn = fetchOk()
    vi.stubGlobal('fetch', fetchFn)
    render(<LandingPage page="releases" />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/release notes/i)
    await screen.findByRole('heading', { name: 'v1.3.0' })
    expect(screen.getByRole('heading', { name: 'v1.2.1' })).toBeInTheDocument()
    expect(screen.getByText('Tags tab')).toBeInTheDocument()
    expect(screen.getByText('Rotation levels')).toBeInTheDocument()
    expect(screen.getByText('Improved')).toBeInTheDocument()
    expect(screen.getByText('Mini player stutter')).toBeInTheDocument()
    expect(screen.getByText('Dec 20, 2026')).toBeInTheDocument()
    expect(String(fetchFn.mock.calls[0][0])).toMatch(/\/release-notes$/)
  })

  it('has no tour or FAQ, and its nav links back to the home page sections', () => {
    vi.stubGlobal('fetch', fetchOk())
    render(<LandingPage page="releases" />)
    expect(document.querySelector('#tour')).toBeNull()
    const nav = screen.getByRole('navigation', { name: /sections/i })
    const hrefs = within(nav).getAllByRole('link').map(a => a.getAttribute('href'))
    expect(hrefs).toEqual(['/#tour', '/#start', '/releases'])
    expect(within(nav).getByRole('link', { name: /release notes/i })).toHaveAttribute('aria-current', 'page')
  })

  it('has Prod, Beta and Roadmap tabs, opening on Prod (#458)', async () => {
    vi.stubGlobal('fetch', fetchOk(RELEASES, ROADMAP, { date: '2026-12-27T19:50:00Z', new: ['Album plays'], improved: [], fixed: [] }))
    render(<LandingPage page="releases" />)
    await screen.findByRole('heading', { name: 'v1.3.0' })
    const tabs = within(screen.getByRole('tablist', { name: /release notes/i })).getAllByRole('tab')
    expect(tabs.map(t => t.textContent)).toEqual(['Prod', 'Beta', 'Roadmap'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('Album plays')).toBeNull()
    expect(screen.queryByText('Tags section')).toBeNull()
    fireEvent.click(tabs[1])
    expect(screen.getByText('Album plays')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'v1.3.0' })).toBeNull()
    fireEvent.click(tabs[2])
    expect(screen.getByRole('heading', { name: 'Tags and discovery' })).toBeInTheDocument()
    expect(screen.getByText('Tags section')).toBeInTheDocument()
  })

  it('opens every release of the current major version and folds older majors', async () => {
    const many = ['v2.1.0', 'v2.0.0', 'v1.9.0', 'v1.8.0', 'v1.7.0', 'v0.1.0'].map((version, i) => ({
      version, date: `2026-12-${20 - i}T00:00:00Z`, new: [], improved: [`Change in ${version}`], fixed: [],
    }))
    vi.stubGlobal('fetch', fetchOk(many, []))
    render(<LandingPage page="releases" />)
    await screen.findByRole('heading', { name: 'v2.0.0' })
    const groups = [...document.querySelectorAll('details.lp-release-older')]
    expect(groups).toHaveLength(2)
    expect(groups.every(g => !g.open)).toBe(true)
    const summary = within(groups[0].querySelector('summary'))
    expect(summary.getByText('v1.x')).toBeInTheDocument()
    expect(summary.getByText('3 releases')).toBeInTheDocument()
    expect(within(groups[0]).getByRole('heading', { name: 'v1.7.0' })).toBeInTheDocument()
    expect(within(groups[1].querySelector('summary')).getByText('1 release')).toBeInTheDocument()
  })

  it('opens every release while they share a major version', async () => {
    const many = ['v1.5.0', 'v1.4.0', 'v1.3.0', 'v1.2.0', 'v1.1.0'].map((version, i) => ({
      version, date: `2026-12-${20 - i}T00:00:00Z`, new: [], improved: [`Change in ${version}`], fixed: [],
    }))
    vi.stubGlobal('fetch', fetchOk(many, []))
    render(<LandingPage page="releases" />)
    await screen.findByRole('heading', { name: 'v1.1.0' })
    expect(document.querySelector('details.lp-release-older')).toBeNull()
  })

  it('says so when the notes cannot load', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<LandingPage page="releases" />)
    await waitFor(() => expect(screen.getByText(/couldn.t load/i)).toBeInTheDocument())
  })

  it('picks the page from the path', async () => {
    const { pageFor } = await import('./landing/pageFor.js')
    expect(pageFor('/releases')).toBe('releases')
    expect(pageFor('/releases/')).toBe('releases')
    expect(pageFor('/')).toBe('home')
    expect(pageFor('/anything')).toBe('home')
  })
})
