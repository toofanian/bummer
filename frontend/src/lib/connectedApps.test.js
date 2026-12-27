import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('../supabaseClient', () => ({ default: { auth: {} } }))

import { connectedAppsEnabled, consentAuthorizationId, hostOf, isConsentPath, relativeTime, serverUrl } from './connectedApps'

describe('connected apps helpers (#453)', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('is off unless the build switches it on', () => {
    expect(connectedAppsEnabled()).toBe(false)
    vi.stubEnv('VITE_MCP_ENABLED', 'true')
    expect(connectedAppsEnabled()).toBe(true)
  })

  it('knows the consent screen by its path or its authorization id', () => {
    expect(isConsentPath({ pathname: '/oauth/consent', search: '?authorization_id=a1' })).toBe(true)
    expect(isConsentPath({ pathname: '/', search: '?authorization_id=a1' })).toBe(true)
    expect(isConsentPath({ pathname: '/', search: '' })).toBe(false)
    expect(consentAuthorizationId({ search: '?authorization_id=abc' })).toBe('abc')
    expect(consentAuthorizationId({ search: '' })).toBe(null)
  })

  it('gives the MCP endpoint under /api', () => {
    expect(serverUrl('https://app.example.com')).toBe('https://app.example.com/api/mcp')
  })

  it('says how long ago', () => {
    const now = Date.parse('2026-12-27T12:00:00Z')
    expect(relativeTime('2026-12-27T11:59:40Z', now)).toBe('Just now')
    expect(relativeTime('2026-12-27T11:55:00Z', now)).toBe('5 min ago')
    expect(relativeTime('2026-12-27T09:00:00Z', now)).toBe('3 h ago')
    expect(relativeTime('2026-12-26T09:00:00Z', now)).toBe('Yesterday')
    expect(relativeTime('2026-12-01T09:00:00Z', now)).toBe('Dec 1')
    expect(relativeTime('2025-12-01T09:00:00Z', now)).toBe('Dec 1, 2025')
    expect(relativeTime('nope', now)).toBe('')
  })

  it('shows the host of a redirect URI', () => {
    expect(hostOf('https://claude.ai/api/mcp/auth_callback')).toBe('claude.ai')
    expect(hostOf('not a url')).toBe('')
  })
})
