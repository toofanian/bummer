import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('../supabaseClient', () => ({ default: { auth: {} } }))
import { markTourPending, tourPending, clearTourPending, tourRequestedInUrl, TOUR_PENDING_KEY } from './tourState'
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

  it('is cleared on sign-out with the other per-user keys', () => {
    expect(USER_DATA_KEYS).toContain(TOUR_PENDING_KEY)
  })

  it('opens from ?tour=1 in the address', () => {
    expect(tourRequestedInUrl('?tour=1')).toBe(true)
    expect(tourRequestedInUrl('?demo=on&tour=1')).toBe(true)
    expect(tourRequestedInUrl('?demo=on')).toBe(false)
  })
})
