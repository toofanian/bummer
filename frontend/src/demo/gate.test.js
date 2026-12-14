import { describe, it, expect } from 'vitest'
import { demoBuildEnabled, demoHostAllowed, resolveDemoActive } from './gate'

describe('demoBuildEnabled', () => {
  const preview = { VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: '224-demo-mode', VITE_DEMO_MODE: 'true' }

  it('is on for a Vercel preview build with the flag set', () => {
    expect(demoBuildEnabled(preview)).toBe(true)
  })

  it('is off without the explicit flag', () => {
    expect(demoBuildEnabled({ ...preview, VITE_DEMO_MODE: undefined })).toBe(false)
    expect(demoBuildEnabled({ ...preview, VITE_DEMO_MODE: '1' })).toBe(false)
  })

  it('is never on for a production build, even with the flag', () => {
    expect(demoBuildEnabled({ ...preview, VERCEL_ENV: 'production' })).toBe(false)
  })

  it('is never on for the beta (staging) or production branches', () => {
    expect(demoBuildEnabled({ ...preview, VERCEL_GIT_COMMIT_REF: 'beta' })).toBe(false)
    expect(demoBuildEnabled({ ...preview, VERCEL_GIT_COMMIT_REF: 'rc' })).toBe(false)
    expect(demoBuildEnabled({ ...preview, VERCEL_GIT_COMMIT_REF: 'production' })).toBe(false)
  })

  it('is off on Vercel when the environment is unknown', () => {
    expect(demoBuildEnabled({ ...preview, VERCEL_ENV: undefined })).toBe(false)
    expect(demoBuildEnabled({ ...preview, VERCEL_ENV: 'development' })).toBe(false)
  })

  it('can be turned on for a local (non-Vercel) build with the flag', () => {
    expect(demoBuildEnabled({ VITE_DEMO_MODE: 'true' })).toBe(true)
    expect(demoBuildEnabled({})).toBe(false)
  })
})

describe('demoHostAllowed', () => {
  it('allows Vercel preview hosts and localhost', () => {
    expect(demoHostAllowed('bummer-git-224-demo-toofanians-projects.vercel.app')).toBe(true)
    expect(demoHostAllowed('localhost')).toBe(true)
    expect(demoHostAllowed('127.0.0.1')).toBe(true)
  })

  it('refuses the production and staging domains', () => {
    expect(demoHostAllowed('thedeathofshuffle.com')).toBe(false)
    expect(demoHostAllowed('www.thedeathofshuffle.com')).toBe(false)
    expect(demoHostAllowed('staging.thedeathofshuffle.com')).toBe(false)
    expect(demoHostAllowed('beta.thedeathofshuffle.com')).toBe(false)
  })

  it('refuses the beta and production branch URLs on vercel.app', () => {
    expect(demoHostAllowed('bummer-git-beta-toofanians-projects.vercel.app')).toBe(false)
    expect(demoHostAllowed('bummer-git-rc-toofanians-projects.vercel.app')).toBe(false)
    expect(demoHostAllowed('bummer-git-production-toofanians-projects.vercel.app')).toBe(false)
  })

  it('refuses look-alike hosts', () => {
    expect(demoHostAllowed('vercel.app.evil.com')).toBe(false)
    expect(demoHostAllowed('')).toBe(false)
  })
})

describe('resolveDemoActive', () => {
  function memoryStorage() {
    const m = new Map()
    return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
  }
  const host = 'bummer-git-224-demo-toofanians-projects.vercel.app'

  it('is off when the build is not a demo build', () => {
    expect(resolveDemoActive({ built: false, hostname: host, search: '', storage: memoryStorage() })).toBe(false)
  })

  it('is on for a demo build on an allowed host', () => {
    expect(resolveDemoActive({ built: true, hostname: host, search: '', storage: memoryStorage() })).toBe(true)
  })

  it('is off on a disallowed host even in a demo build', () => {
    expect(resolveDemoActive({ built: true, hostname: 'thedeathofshuffle.com', search: '', storage: memoryStorage() })).toBe(false)
  })

  it('?demo=off switches to real login for the tab, ?demo=on switches back', () => {
    const storage = memoryStorage()
    expect(resolveDemoActive({ built: true, hostname: host, search: '?demo=off', storage })).toBe(false)
    expect(resolveDemoActive({ built: true, hostname: host, search: '', storage })).toBe(false)
    expect(resolveDemoActive({ built: true, hostname: host, search: '?demo=on', storage })).toBe(true)
    expect(resolveDemoActive({ built: true, hostname: host, search: '', storage })).toBe(true)
  })

  it('?demo=onboarding turns demo mode back on, like ?demo=on', () => {
    const storage = memoryStorage()
    resolveDemoActive({ built: true, hostname: host, search: '?demo=off', storage })
    expect(resolveDemoActive({ built: true, hostname: host, search: '?demo=onboarding', storage })).toBe(true)
  })
})

describe('demoBuildEnabled fails closed (#238)', () => {
  const preview = { VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: '224-demo-mode', VITE_DEMO_MODE: 'true' }

  // Only a build with no Vercel variables at all counts as local.
  it('is off for a Vercel build whose branch is unknown', () => {
    expect(demoBuildEnabled({ ...preview, VERCEL_GIT_COMMIT_REF: undefined })).toBe(false)
    expect(demoBuildEnabled({ ...preview, VERCEL_GIT_COMMIT_REF: '' })).toBe(false)
  })

  it('treats any Vercel variable as a Vercel build, even without VERCEL=1', () => {
    expect(demoBuildEnabled({ ...preview, VERCEL: undefined, VERCEL_ENV: 'production' })).toBe(false)
    expect(demoBuildEnabled({ VITE_DEMO_MODE: 'true', VERCEL_GIT_COMMIT_REF: 'production' })).toBe(false)
    expect(demoBuildEnabled({ VITE_DEMO_MODE: 'true', VERCEL_URL: 'bummer-abc.vercel.app' })).toBe(false)
  })

  it('is off when the app is configured as a non-preview environment', () => {
    // beta is a Vercel preview deploy but overrides VITE_VERCEL_ENV.
    expect(demoBuildEnabled({ ...preview, VITE_VERCEL_ENV: 'staging' })).toBe(false)
    expect(demoBuildEnabled({ ...preview, VITE_VERCEL_ENV: 'preview' })).toBe(true)
  })

  it('ignores branch name case and whitespace tricks', () => {
    expect(demoBuildEnabled({ ...preview, VERCEL_GIT_COMMIT_REF: 'RC' })).toBe(false)
    expect(demoBuildEnabled({ ...preview, VERCEL_GIT_COMMIT_REF: ' Beta ' })).toBe(false)
    expect(demoBuildEnabled({ ...preview, VERCEL_GIT_COMMIT_REF: ' production ' })).toBe(false)
  })
})
