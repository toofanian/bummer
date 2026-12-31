import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('../supabaseClient', () => ({ default: { auth: {} } }))
vi.unmock('./tourState')
import { markTourPending, markTourAfterConnect, pendingTour, tourPending, clearTourPending, tourRequestedInUrl, TOUR_PENDING_KEY, markTourSeen, tourSeen, TOUR_SEEN_KEY } from './tourState'
import { USER_DATA_KEYS } from '../hooks/useAuth'

describe('tourState (#355)', () => {
  beforeEach(() => localStorage.clear())

  it('is pending only after the setup wizard marks it', () => {
    expect(tourPending()).toBe(false)
    markTourPending()
    expect(tourPending()).toBe(true)
    clearTourPending()
    expect(tourPending()).toBe(false)
  })

  it('after connecting a service: the whole tour if not seen yet, else only Playback (#397)', () => {
    expect(pendingTour()).toBeNull()
    markTourAfterConnect()
    expect(pendingTour()).toBe('all')
    clearTourPending()
    markTourSeen()
    markTourAfterConnect()
    expect(pendingTour()).toBe('playback')
    expect(tourPending()).toBe(true)
    clearTourPending()
    expect(pendingTour()).toBeNull()
  })

  it('is cleared on sign-out with the other per-user keys', () => {
    expect(USER_DATA_KEYS).toContain(TOUR_PENDING_KEY)
  })

  it('remembers on this device that the tour was seen (#391)', () => {
    expect(tourSeen()).toBe(false)
    markTourSeen()
    expect(tourSeen()).toBe(true)
    // Kept on sign-out, so signing back in doesn't show it again.
    expect(USER_DATA_KEYS).not.toContain(TOUR_SEEN_KEY)
  })

  it('opens from ?tour=1 in the address', () => {
    expect(tourRequestedInUrl('?tour=1')).toBe(true)
    expect(tourRequestedInUrl('?demo=on&tour=1')).toBe(true)
    expect(tourRequestedInUrl('?demo=on')).toBe(false)
  })
})
