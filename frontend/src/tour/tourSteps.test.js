import { describe, it, expect } from 'vitest'
import { tourSteps } from './tourSteps'

const ids = steps => steps.map(s => s.id)

describe('tourSteps (#355)', () => {
  it('walks the app in order on the phone, with the gestures step', () => {
    expect(ids(tourSteps({ isMobile: true }))).toEqual([
      'welcome', 'player', 'home', 'album', 'filter', 'rotation', 'tags', 'tags-tab',
      'digest', 'gestures', 'settings',
    ])
  })

  it('leaves the phone gestures out on desktop', () => {
    expect(ids(tourSteps({ isMobile: false }))).not.toContain('gestures')
  })

  it('says press and hold on the phone, right-click on desktop', () => {
    const phone = tourSteps({ isMobile: true }).find(s => s.id === 'album')
    const desk = tourSteps({ isMobile: false }).find(s => s.id === 'album')
    expect(phone.points.join()).toMatch(/press and hold/i)
    expect(desk.points.join()).toMatch(/right-click/i)
  })

  it('opens the tab each step points at', () => {
    const byId = Object.fromEntries(tourSteps({ isMobile: true }).map(s => [s.id, s]))
    expect(byId.home.view).toBe('home')
    expect(byId.filter.view).toBe('library')
    expect(byId.digest.view).toBe('digest')
  })

  it('skips what the app already makes plain, like the Library tabs', () => {
    expect(ids(tourSteps({ isMobile: true }))).not.toContain('library')
    expect(ids(tourSteps({ isMobile: false }))).not.toContain('library')
  })

  it('only shows the Tags tab step when the app has that tab', () => {
    const step = tourSteps({ isMobile: true }).find(s => s.id === 'tags-tab')
    expect(step.optional).toBe(true)
  })
})

describe('tourSteps wording (#355)', () => {
  it('names the buttons as they read, in bold', () => {
    const steps = tourSteps({ isMobile: true })
    expect(steps[0].points.join()).toContain('**Next**')
    expect(steps[0].points.join()).toContain('**Skip tour**')
    expect(steps.at(-1).points.join()).toContain('**Take the tour**')
  })
})

describe('tourSteps lists (#355)', () => {
  it('lists the Home rows one per bullet', () => {
    const home = tourSteps({ isMobile: true }).find(s => s.id === 'home')
    expect(home.points.map(p => p.match(/\*\*(.+?)\*\*/)[1])).toEqual(['Added', 'Played', 'Related', 'Lost'])
  })
})

describe('tourSteps playback (#355)', () => {
  it('tells iPhone listeners to start a track in the Spotify app first', () => {
    for (const isMobile of [true, false]) {
      const player = tourSteps({ isMobile }).find(s => s.id === 'player')
      expect(player.points.join()).toMatch(/iPhone.*Spotify app/)
    }
  })
})

describe('tourSteps rotation levels (#355)', () => {
  it('names the levels as the app does (Niche, #362)', () => {
    const rotation = tourSteps({ isMobile: true }).find(s => s.id === 'rotation')
    expect(rotation.points[0]).toBe('**Core**, **High**, **Low** or **Niche**')
  })
})
