// Security headers served by Vercel for every route (issue #238).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const vercel = JSON.parse(readFileSync(resolve(__dirname, '../../vercel.json'), 'utf8'))
const all = vercel.headers.find(h => h.source === '/(.*)').headers
const header = name => all.find(h => h.key.toLowerCase() === name.toLowerCase())?.value

function csp() {
  const value = header('Content-Security-Policy') ?? ''
  return Object.fromEntries(
    value.split(';').map(d => d.trim()).filter(Boolean).map(d => {
      const [name, ...sources] = d.split(/\s+/)
      return [name, sources]
    })
  )
}

describe('vercel.json security headers', () => {
  it('sets a Content-Security-Policy that only runs our own scripts', () => {
    const p = csp()
    expect(p['default-src']).toEqual(["'self'"])
    expect(p['script-src']).toContain("'self'")
    expect(p['script-src']).not.toContain("'unsafe-inline'")
    expect(p['script-src']).not.toContain("'unsafe-eval'")
    expect(p['object-src']).toEqual(["'none'"])
    expect(p['base-uri']).toEqual(["'self'"])
    expect(p['frame-ancestors']).toEqual(["'none'"])
  })

  it('allows the services the app talks to', () => {
    const p = csp()
    expect(p['connect-src']).toEqual(expect.arrayContaining([
      "'self'",
      'https://qahbkhrpqeslmtiovgrb.supabase.co',
      'wss://qahbkhrpqeslmtiovgrb.supabase.co',
      'https://accounts.spotify.com',
    ]))
    // Album search calls MusicBrainz from the browser (#397); covers come
    // from coverartarchive.org and redirect to *.archive.org, both covered
    // by img-src https: below.
    expect(p['connect-src']).toContain('https://musicbrainz.org')
    expect(p['script-src']).toContain('https://js-cdn.music.apple.com')
    expect(p['style-src']).toContain('https://fonts.googleapis.com')
    expect(p['font-src']).toContain('https://fonts.gstatic.com')
    // Album art comes from several Spotify and Apple CDNs.
    expect(p['img-src']).toEqual(expect.arrayContaining(["'self'", 'data:', 'https:']))
    // The preview login form posts to prod, which redirects to Spotify.
    expect(p['form-action']).toEqual(expect.arrayContaining([
      "'self'",
      'https://thedeathofshuffle.com',
      'https://accounts.spotify.com',
    ]))
  })

  it('sets HSTS, referrer, permissions, framing and sniffing headers', () => {
    expect(header('Strict-Transport-Security')).toMatch(/max-age=\d{8,}/)
    expect(header('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
    expect(header('Permissions-Policy')).toMatch(/camera=\(\)/)
    expect(header('Permissions-Policy')).toMatch(/microphone=\(\)/)
    expect(header('Permissions-Policy')).toMatch(/geolocation=\(\)/)
    expect(header('X-Frame-Options')).toBe('DENY')
    expect(header('X-Content-Type-Options')).toBe('nosniff')
  })
})
