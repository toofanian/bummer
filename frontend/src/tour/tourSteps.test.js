import { describe, it, expect } from 'vitest'
import { tourSteps } from './tourSteps'

const ids = steps => steps.map(s => s.id)

describe('tourSteps (#355)', () => {
  it('walks the app in order on the phone', () => {
    expect(ids(tourSteps({ isMobile: true }))).toEqual([
      'welcome', 'player', 'home-section', 'home', 'album', 'library-section', 'search', 'filter', 'rotation', 'tags',
      'digest-section', 'digest', 'settings-section', 'settings',
    ])
  })

  it('has no step just for swipes', () => {
    expect(ids(tourSteps({ isMobile: true }))).not.toContain('gestures')
    expect(ids(tourSteps({ isMobile: false }))).not.toContain('gestures')
  })

  it('says press and hold on the phone, right-click on desktop', () => {
    const phone = tourSteps({ isMobile: true }).find(s => s.id === 'album')
    const desk = tourSteps({ isMobile: false }).find(s => s.id === 'album')
    expect(phone.body).toMatch(/press and hold/i)
    expect(desk.body).toMatch(/right-click/i)
  })

  it('opens the tab each step points at', () => {
    const byId = Object.fromEntries(tourSteps({ isMobile: true }).map(s => [s.id, s]))
    expect(byId.home.view).toBe('home')
    expect(byId.filter.view).toBe('library')
    expect(byId.digest.view).toBe('digest')
    expect(byId.settings.view).toBe('settings')
    expect(byId.settings.target).toBe('[data-tour="help"]')
  })

  it('introduces each section on its tab before the parts inside it', () => {
    const steps = tourSteps({ isMobile: false })
    const byId = Object.fromEntries(steps.map(s => [s.id, s]))
    for (const [id, tab] of [['home-section', 'home'], ['library-section', 'library'], ['digest-section', 'digest'], ['settings-section', 'settings']]) {
      expect(byId[id].target).toBe(`[data-tour="nav-${tab}"]`)
      expect(byId[id].view).toBe(tab)
    }
    const at = id => steps.findIndex(s => s.id === id)
    expect(at('home-section')).toBeLessThan(at('home'))
    expect(at('library-section')).toBeLessThan(at('filter'))
    expect(at('digest-section')).toBeLessThan(at('digest'))
    expect(at('settings-section')).toBeLessThan(at('settings'))
  })

  it('goes into Digest and says what each of its views is for', () => {
    for (const isMobile of [true, false]) {
      const digest = tourSteps({ isMobile }).find(s => s.id === 'digest')
      expect(digest.target).toBe('[data-tour="digest-tabs"]')
      expect(digest.view).toBe('digest')
      expect(digest.points).toHaveLength(3)
      for (const p of digest.points) expect(p).toMatch(/\*\*.+?\*\*.*:\s\S/)
    }
  })

  it('skips what the app already makes plain, like the Library tabs', () => {
    expect(ids(tourSteps({ isMobile: true }))).not.toContain('library')
    expect(ids(tourSteps({ isMobile: false }))).not.toContain('library')
  })

  it('has no Tags tab step: tags live in the Library filter (#439)', () => {
    expect(ids(tourSteps({ isMobile: true }))).not.toContain('tags-tab')
  })
})

describe('tourSteps wording (#355)', () => {
  it('opens with no lead paragraph, just the title and how to move on', () => {
    const welcome = tourSteps({ isMobile: true })[0]
    expect(welcome.body).toBeUndefined()
  })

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
  it('calls rotation a tag, not something Bummer acts on', () => {
    const rotation = tourSteps({ isMobile: true }).find(s => s.id === 'rotation')
    expect(rotation.body).toMatch(/^A tag/)
    expect(rotation.body).not.toMatch(/Bummer|guess/)
  })

  it('names the levels as the app does (Niche, #362)', () => {
    const rotation = tourSteps({ isMobile: true }).find(s => s.id === 'rotation')
    const named = rotation.points.join(' ').match(/\*\*(.+?)\*\*/g).map(n => n.slice(2, -2))
    expect(named).toEqual(['Core', 'High', 'Low', 'Niche'])
  })
})

describe('tourSteps purpose (#355)', () => {
  it('says what each Filter choice is for, not just its name', () => {
    const filter = tourSteps({ isMobile: false }).find(s => s.id === 'filter')
    for (const p of filter.points) expect(p).toMatch(/\*\*.+?\*\*.*:\s\S/)
  })

  it('points at search, which finds any album to save (#397)', () => {
    for (const isMobile of [true, false]) {
      const steps = tourSteps({ isMobile })
      const search = steps.find(s => s.id === 'search')
      expect(search.target).toBe('[data-tour="library-search"]')
      expect(search.view).toBe('library')
      expect(`${search.body} ${search.points.join(' ')}`).toMatch(/\*\*More\*\*/)
      expect(steps.findIndex(s => s.id === 'search')).toBe(steps.findIndex(s => s.id === 'library-section') + 1)
    }
  })

  it('with no streaming service, says playback needs one and the rest works without (#397)', () => {
    const player = tourSteps({ isMobile: true, serviceConnected: false }).find(s => s.id === 'player')
    const text = `${player.body} ${player.points.join(' ')}`
    expect(player.body).toBe('Bummer plays through a streaming service. Connect one when you want to listen.')
    expect(player.points[0]).toBe('Press **Play** on an album, or go to **Settings**, to connect one')
    expect(text).toMatch(/without one/i)
    expect(text).not.toMatch(/connects one/)
    expect(text).not.toMatch(/Spotify/)
    expect(player.target).toBe('[data-tour="player"]')
  })

  it('with a service connected, keeps the playback step as it was', () => {
    const player = tourSteps({ isMobile: true, serviceConnected: true }).find(s => s.id === 'player')
    expect(player.body).toMatch(/runs the Spotify player/)
  })
})
