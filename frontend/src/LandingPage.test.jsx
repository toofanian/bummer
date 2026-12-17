import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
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
    expect(ids).toEqual(['ethos', 'tour', 'commitments', 'start', 'faq'])
  })

  it('links every "Open Bummer" button to the app', () => {
    render(<LandingPage />)
    const links = screen.getAllByRole('link', { name: /open bummer/i })
    expect(links.length).toBeGreaterThanOrEqual(2)
    for (const a of links) expect(a).toHaveAttribute('href', APP_URL)
  })

  it('nav links jump to sections on the page', () => {
    render(<LandingPage />)
    const nav = screen.getByRole('navigation', { name: /sections/i })
    const hrefs = within(nav).getAllByRole('link').map(a => a.getAttribute('href'))
    expect(hrefs).toEqual(['#ethos', '#tour', '#commitments', '#start'])
    for (const h of hrefs) expect(document.querySelector(h)).not.toBeNull()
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
