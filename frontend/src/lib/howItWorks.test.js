import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { HOW_IT_WORKS } from './howItWorks'

const REPO = resolve(__dirname, '../../..')

describe('How it works entries (#446)', () => {
  it('has the behind-the-scenes topics, each with a question and an answer', () => {
    expect(HOW_IT_WORKS.length).toBeGreaterThanOrEqual(8)
    const ids = HOW_IT_WORKS.map(e => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const entry of HOW_IT_WORKS) {
      expect(entry.question).toMatch(/\?$/)
      expect(entry.answer.length).toBeGreaterThan(0)
    }
    expect(ids).toEqual(expect.arrayContaining(['plays', 'gaps', 'home', 'genres', 'label-logos', 'data']))
  })

  it('explains that adding and removing albums reaches your music service (#397)', () => {
    const entry = HOW_IT_WORKS.find(e => e.id === 'saving')
    expect(entry.answer.join(' ')).toMatch(/music service/)
    expect(entry.sources).toContain('backend/routers/saved_albums.py')
  })

  it('explains that search matches names only, per tab (#486)', () => {
    const entry = HOW_IT_WORKS.find(e => e.id === 'search')
    expect(entry.answer.join(' ')).toMatch(/album titles/)
    expect(entry.sources).toEqual(expect.arrayContaining(['frontend/src/components/library/LibraryView.jsx', 'frontend/src/components/catalog/SearchMore.jsx']))
  })

  // Each entry names the code that makes its rule, so a change there can find
  // the words that describe it (and this fails if that code moves).
  it('names code that exists for every rule it explains', () => {
    for (const entry of HOW_IT_WORKS) {
      expect(entry.sources.length, entry.id).toBeGreaterThan(0)
      for (const path of entry.sources) {
        expect(existsSync(resolve(REPO, path)), `${entry.id}: ${path}`).toBe(true)
      }
    }
  })

  it('keeps the play rule in step with the backend: three tracks in a row', () => {
    const plays = HOW_IT_WORKS.find(e => e.id === 'plays')
    expect(plays.sources).toContain('backend/album_listens.py')
    expect(JSON.stringify(plays.answer)).toMatch(/three/i)
  })

  // Bummer does follow what's playing while it's open; only listening it
  // missed comes from the recently played list later.
  it('says what Bummer sees while open and what it learns later', () => {
    const timing = JSON.stringify(HOW_IT_WORKS.find(e => e.id === 'play-timing').answer)
    expect(timing).not.toMatch(/doesn\\u2019t watch|doesn't watch|doesn’t watch/i)
    expect(timing).toMatch(/while it\u2019s open|while Bummer is open/i)
    expect(timing).toMatch(/closed|another device/i)
  })

  it('never frames Spotify as the home of your music', () => {
    expect(JSON.stringify(HOW_IT_WORKS)).not.toMatch(/spotify/i)
  })

  // Services differ (how many recent tracks they keep, what they list), so
  // the answers explain the mechanics without one service's numbers.
  it('leaves out service-specific limits like the 50 recent tracks', () => {
    const text = JSON.stringify(HOW_IT_WORKS)
    expect(text).not.toMatch(/\b50\b/)
    expect(text).not.toMatch(/three hours/i)
  })
})
