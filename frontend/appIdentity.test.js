import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  resolveAppEnv,
  getAppIdentity,
  buildManifest,
  applyIdentityToHtml,
  appIdentityPlugin,
  ICON_FILES,
} from './appIdentity.js'

const publicDir = resolve(__dirname, 'public')

describe('resolveAppEnv', () => {
  it('is production when VERCEL_ENV is production', () => {
    expect(resolveAppEnv({ VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF: 'production' })).toBe('production')
  })

  it('is beta for the beta branch deploy', () => {
    expect(resolveAppEnv({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'beta' })).toBe('beta')
  })

  it('no longer treats the old rc branch as its own environment', () => {
    expect(resolveAppEnv({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'rc' })).toBe('preview')
  })

  it('is preview for any other branch deploy', () => {
    expect(resolveAppEnv({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: '15-app-icons' })).toBe('preview')
  })

  it('is preview for local dev (no Vercel env)', () => {
    expect(resolveAppEnv({})).toBe('preview')
  })
})

describe('getAppIdentity', () => {
  it.each([
    ['production', 'Bummer'],
    ['beta', 'Bummer Beta'],
    ['preview', 'Bummer Preview'],
  ])('%s is named %s', (env, name) => {
    expect(getAppIdentity(env).name).toBe(name)
  })

  it('gives each environment its own icon folder', () => {
    const dirs = ['production', 'beta', 'preview'].map((e) => getAppIdentity(e).iconDir)
    expect(new Set(dirs).size).toBe(3)
  })

  it.each(['production', 'beta', 'preview'])('has every icon file on disk for %s', (env) => {
    const { iconDir } = getAppIdentity(env)
    for (const file of Object.values(ICON_FILES)) {
      expect(existsSync(resolve(publicDir, iconDir.replace(/^\//, ''), file))).toBe(true)
    }
  })
})

describe('buildManifest', () => {
  const manifest = buildManifest(getAppIdentity('beta'))

  it('uses the environment name for name and short_name', () => {
    expect(manifest.name).toBe('Bummer Beta')
    expect(manifest.short_name).toBe('Bummer Beta')
  })

  it('lists 192, 512 and maskable 512 icons from the environment folder', () => {
    expect(manifest.icons).toEqual([
      { src: '/icons/beta/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/beta/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/beta/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ])
  })

  it('keeps the standalone app settings', () => {
    expect(manifest.start_url).toBe('/')
    expect(manifest.display).toBe('standalone')
  })
})

describe('applyIdentityToHtml', () => {
  const html = readFileSync(resolve(__dirname, 'app.html'), 'utf8')
  const out = applyIdentityToHtml(html, getAppIdentity('preview'))

  it('sets the page title', () => {
    expect(out).toContain('<title>Bummer Preview</title>')
    expect(out).not.toContain('<title>Bummer</title>')
  })

  it('sets the home-screen title', () => {
    expect(out).toContain('<meta name="apple-mobile-web-app-title" content="Bummer Preview" />')
  })

  it('points the favicon at the environment icon', () => {
    expect(out).toContain('<link rel="icon" type="image/png" href="/icons/preview/favicon-32.png" />')
    expect(out).not.toContain('data:image/svg+xml')
  })

  it('adds an apple-touch-icon', () => {
    expect(out).toContain('<link rel="apple-touch-icon" href="/icons/preview/apple-touch-icon.png" />')
  })
})

describe('appIdentityPlugin', () => {
  it('emits manifest.json for the environment at build time', () => {
    const emitted = []
    const plugin = appIdentityPlugin({ VERCEL_ENV: 'production' })
    plugin.generateBundle.call({ emitFile: (f) => emitted.push(f) })
    expect(emitted).toHaveLength(1)
    expect(emitted[0].fileName).toBe('manifest.json')
    expect(JSON.parse(emitted[0].source).name).toBe('Bummer')
  })

  it('no longer ships a static manifest that would shadow the generated one', () => {
    expect(existsSync(resolve(publicDir, 'manifest.json'))).toBe(false)
  })
})
