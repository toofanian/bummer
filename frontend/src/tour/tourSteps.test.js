import { describe, it, expect } from 'vitest'
import { tourSteps } from './tourSteps'

const ids = steps => steps.map(s => s.id)

describe('tourSteps (#355)', () => {
  it('walks the app in order on the phone, with the gestures step', () => {
    expect(ids(tourSteps({ isMobile: true }))).toEqual([
      'welcome', 'home', 'album', 'library', 'filter', 'rotation', 'tags', 'tags-tab',
      'digest', 'player', 'gestures', 'settings',
    ])
  })

  it('leaves the phone gestures out on desktop', () => {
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
  })

  it('only shows the Tags tab step when the app has that tab', () => {
    const step = tourSteps({ isMobile: true }).find(s => s.id === 'tags-tab')
    expect(step.optional).toBe(true)
  })
})
