import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import LandingPage from '../LandingPage.jsx'
import { LegalPage } from './LegalPage.jsx'
import { pageFor } from './pageFor.js'

// Google brand verification needs a public privacy policy and terms on our
// own domain, linked from the home page (#384).
describe('Privacy and terms pages (#384)', () => {
  it('routes /privacy and /terms to their pages, anything else to the landing page', () => {
    expect(pageFor('/privacy')).toBe('privacy')
    expect(pageFor('/privacy/')).toBe('privacy')
    expect(pageFor('/terms')).toBe('terms')
    expect(pageFor('/')).toBe('home')
    expect(pageFor('/anything')).toBe('home')
  })

  it('privacy page names the app and says what it stores and how to delete it', () => {
    render(<LegalPage page="privacy" />)
    expect(screen.getByRole('heading', { level: 1, name: /privacy policy/i })).toBeInTheDocument()
    const text = document.body.textContent
    expect(text).toMatch(/Bummer/)
    expect(text).toMatch(/Google/)
    expect(text).toMatch(/delete account/i)
    expect(text).toMatch(/do not sell/i)
  })

  it('the privacy policy says health stats are anonymous and their totals public (#508)', () => {
    render(<LegalPage page="privacy" />)
    const text = document.body.textContent
    expect(text).toMatch(/random id/i)
    expect(text).toMatch(/30 days/)
    expect(text).toMatch(/public/i)
    expect(screen.getByRole('link', { name: /thedeathofshuffle\.com\/health/ })).toHaveAttribute('href', '/health')
  })

  it('terms page names the app', () => {
    render(<LegalPage page="terms" />)
    expect(screen.getByRole('heading', { level: 1, name: /terms of service/i })).toBeInTheDocument()
    expect(document.body.textContent).toMatch(/Bummer/)
  })

  it('the privacy policy says plays come from recently played tracks (#419)', () => {
    render(<LegalPage page="privacy" />)
    const text = document.body.textContent
    expect(text).toMatch(/recently played/i)
    expect(text).not.toMatch(/plays started in Bummer/)
  })

  it('each page links back home and to the other page', () => {
    render(<LegalPage page="privacy" />)
    expect(screen.getByRole('link', { name: /terms/i })).toHaveAttribute('href', '/terms')
    expect(screen.getAllByRole('link', { name: /bummer/i })[0]).toHaveAttribute('href', '/')
  })

  it('the landing page footer links to both', () => {
    render(<LandingPage />)
    const footer = screen.getByRole('navigation', { name: /links/i })
    expect(footer.querySelector('a[href="/privacy"]')).not.toBeNull()
    expect(footer.querySelector('a[href="/terms"]')).not.toBeNull()
  })
})

// Launch review (#509): what Spotify's Developer Terms (section V) and
// privacy law basics ask of these pages.
describe('Privacy and terms cover launch requirements (#509)', () => {
  const textOf = page => { render(<LegalPage page={page} />); return document.body.textContent }

  it('privacy no longer says Bummer never changes the saved albums (#436 writes to Spotify)', () => {
    const text = textOf('privacy')
    expect(text).not.toMatch(/doesn.t change your saved albums/i)
    expect(text).toMatch(/save or remove an album/i)
  })

  it('privacy names every service that sees data', () => {
    const text = textOf('privacy')
    for (const name of ['Supabase', 'Vercel', 'Google', 'Spotify', 'MusicBrainz', 'Cover Art Archive', 'Wikidata', 'fanart.tv']) {
      expect(text, name).toContain(name)
    }
  })

  it('privacy covers browser storage, retention, rights, children, transfers and changes', () => {
    const text = textOf('privacy')
    expect(text).toMatch(/cookies/i)
    expect(text).toMatch(/local storage/i)
    expect(text).toMatch(/how long/i)
    expect(text).toMatch(/your rights/i)
    expect(text).toMatch(/13/)
    expect(text).toMatch(/United States/)
    expect(text).toMatch(/disconnect/i)
    expect(text).toMatch(/changes to this policy/i)
  })

  it('terms carry the minimum terms Spotify requires', () => {
    const text = textOf('terms')
    expect(text).toMatch(/third.party beneficiary/i)
    expect(text).toMatch(/reverse.engineer/i)
    expect(text).toMatch(/derivative works/i)
    expect(text).toMatch(/implied warranties/i)
    expect(text).toMatch(/not affiliated with/i)
  })

  it('both pages give a way to reach us without a GitHub account', () => {
    for (const page of ['privacy', 'terms']) {
      const text = textOf(page)
      expect(text, page).toMatch(/Send feedback/)
      document.body.innerHTML = ''
    }
  })
})

describe('vercel.json routes /privacy, /terms and /health on every host (#384, #508)', () => {
  it('rewrites them to the landing page before the app catch-all', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const cfg = JSON.parse(readFileSync(resolve(__dirname, '../../../vercel.json'), 'utf8'))
    const catchAll = cfg.rewrites.findIndex(r => r.destination === '/app.html')
    for (const path of ['/privacy', '/terms', '/health']) {
      const i = cfg.rewrites.findIndex(r => r.source === path && r.destination === '/landing.html' && !r.has)
      expect(i, path).toBeGreaterThan(-1)
      expect(i, path).toBeLessThan(catchAll)
    }
  })
})
