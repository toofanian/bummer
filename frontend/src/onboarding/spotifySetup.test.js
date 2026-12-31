import { describe, it, expect, beforeEach } from 'vitest'
import {
  STEPS,
  parseClientId,
  redirectUriFor,
  loadLocalProgress,
  saveLocalProgress,
  clearLocalProgress,
  pickNewerProgress,
  callbackError,
} from './spotifySetup'

const ID = '0123456789abcdef0123456789abcdef'

describe('STEPS', () => {
  it('lists the wizard steps in order, matching the backend', () => {
    expect(STEPS).toEqual(['why', 'login', 'create', 'client_id', 'connect'])
  })
})

describe('parseClientId', () => {
  it('accepts a clean Client ID', () => {
    expect(parseClientId(ID)).toEqual({ value: ID, error: null })
  })

  it('trims spaces, newlines, quotes and invisible characters', () => {
    expect(parseClientId(`  "${ID}"\n`).value).toBe(ID)
    expect(parseClientId(`\u200B${ID}\u00A0`).value).toBe(ID)
  })

  it('lowercases an uppercase paste', () => {
    expect(parseClientId(ID.toUpperCase()).value).toBe(ID)
  })

  it('pulls the ID out of a pasted dashboard URL', () => {
    const r = parseClientId(`https://developer.spotify.com/dashboard/${ID}/settings`)
    expect(r).toEqual({ value: ID, error: null })
  })

  it('pulls the ID out of a "Client ID" label paste', () => {
    expect(parseClientId(`Client ID ${ID}`).value).toBe(ID)
  })

  it('asks for a value when empty', () => {
    expect(parseClientId('   ').error).toMatch(/paste your client id/i)
  })

  it('says how many characters are missing when too short', () => {
    const r = parseClientId(ID.slice(0, 30))
    expect(r.value).toBeNull()
    expect(r.error).toMatch(/32 characters/)
    expect(r.error).toMatch(/30/)
  })

  it('says it is too long', () => {
    expect(parseClientId(ID + 'ab').error).toMatch(/too long/i)
  })

  it('names characters a Client ID cannot have', () => {
    const r = parseClientId('0123456789abcdef0123456789abcdez')
    expect(r.error).toMatch(/only.*0.9.*a.f/i)
  })

  it('warns that a URL without an ID is the wrong thing', () => {
    expect(parseClientId('https://developer.spotify.com/dashboard').error).toMatch(/link/i)
  })

  it('refuses a redirect URI pasted into the wrong box', () => {
    expect(parseClientId('https://thedeathofshuffle.com/auth/spotify/callback').error).toMatch(/redirect uri/i)
  })
})

describe('redirectUriFor', () => {
  it('uses the configured redirect URI in production', () => {
    expect(redirectUriFor({ preview: false, demo: false, redirectUri: 'https://x.com/auth/spotify/callback', prodOrigin: 'https://x.com' }))
      .toBe('https://x.com/auth/spotify/callback')
  })

  it('uses the prod callback proxy on real previews', () => {
    expect(redirectUriFor({ preview: true, demo: false, redirectUri: 'r', prodOrigin: 'https://x.com' }))
      .toBe('https://x.com/api/auth/callback-proxy')
  })

  it('shows the production URI in the demo, which is what real users see', () => {
    expect(redirectUriFor({ preview: true, demo: true, redirectUri: 'r', prodOrigin: 'https://x.com' }))
      .toBe('https://x.com/auth/spotify/callback')
  })
})

describe('local progress', () => {
  beforeEach(() => localStorage.clear())

  it('round-trips step and client id with a timestamp', () => {
    saveLocalProgress({ step: 'create', clientId: ID }, 1000)
    expect(loadLocalProgress()).toEqual({ step: 'create', clientId: ID, updatedAt: 1000 })
  })

  it('reads a step saved before the form steps were merged (#433) as the form step', () => {
    for (const old of ['details', 'redirect', 'save']) {
      localStorage.setItem('bummer_onboarding', JSON.stringify({ step: old, updatedAt: 1 }))
      expect(loadLocalProgress().step).toBe('create')
    }
    localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'test', updatedAt: 1 }))
    expect(loadLocalProgress()).toBeNull()
  })

  it('ignores garbage and unknown steps', () => {
    localStorage.setItem('bummer_onboarding', '{nope')
    expect(loadLocalProgress()).toBeNull()
    localStorage.setItem('bummer_onboarding', JSON.stringify({ step: 'evil', updatedAt: 1 }))
    expect(loadLocalProgress()).toBeNull()
  })

  it('clears', () => {
    saveLocalProgress({ step: 'why' })
    clearLocalProgress()
    expect(loadLocalProgress()).toBeNull()
  })
})

describe('pickNewerProgress', () => {
  const local = { step: 'create', clientId: null, updatedAt: Date.parse('2026-12-14T07:00:00Z') }

  it('prefers the server when it is newer (another device moved ahead)', () => {
    const server = { step: 'client_id', client_id: ID, updated_at: '2026-12-14T08:00:00+00:00' }
    expect(pickNewerProgress(local, server)).toEqual({ step: 'client_id', clientId: ID, updatedAt: Date.parse('2026-12-14T08:00:00Z') })
  })

  it('keeps local when it is newer', () => {
    const server = { step: 'why', client_id: null, updated_at: '2026-12-14T06:00:00+00:00' }
    expect(pickNewerProgress(local, server)).toBe(local)
  })

  it('handles either side missing', () => {
    expect(pickNewerProgress(null, { step: null })).toBeNull()
    expect(pickNewerProgress(local, null)).toBe(local)
    expect(pickNewerProgress(null, { step: 'save', client_id: null, updated_at: '2026-12-14T06:00:00Z' }).step).toBe('create')
  })

  it('ignores an unknown server step', () => {
    expect(pickNewerProgress(null, { step: 'bogus', updated_at: '2026-12-14T06:00:00Z' })).toBeNull()
  })
})

describe('callbackError', () => {
  it('explains a cancelled authorization', () => {
    expect(callbackError('access_denied')).toMatch(/cancel/i)
  })

  it('has a fallback for unknown errors', () => {
    expect(callbackError('weird_thing')).toMatch(/spotify/i)
  })
})
