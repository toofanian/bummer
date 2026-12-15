// Per-environment app identity (issue #15).
//
// Production, the beta staging deploy (the `rc` branch) and other previews get their own
// name and icon so they are easy to tell apart on the iPhone home screen.
// The environment is picked at build time from Vercel's system env vars.
// Icons live in public/icons/<env>/ and are made by scripts/generate-icons.mjs.

export const ICON_FILES = {
  favicon: 'favicon-32.png',
  appleTouch: 'apple-touch-icon.png',
  icon192: 'icon-192.png',
  icon512: 'icon-512.png',
  maskable512: 'icon-maskable-512.png',
}

const IDENTITIES = {
  production: { name: 'Bummer', iconDir: '/icons/production' },
  beta: { name: 'Bummer Beta', iconDir: '/icons/beta' },
  preview: { name: 'Bummer Preview', iconDir: '/icons/preview' },
}

export function resolveAppEnv(env) {
  if (env.VERCEL_ENV === 'production') return 'production'
  if (env.VERCEL_GIT_COMMIT_REF === 'rc') return 'beta'
  return 'preview'
}

export function getAppIdentity(appEnv) {
  return IDENTITIES[appEnv]
}

export function buildManifest({ name, iconDir }) {
  return {
    name,
    short_name: name,
    description: 'Personal music library with sorting, collections, and playback control',
    start_url: '/',
    display: 'standalone',
    background_color: '#111111',
    theme_color: '#111111',
    icons: [
      { src: `${iconDir}/${ICON_FILES.icon192}`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${iconDir}/${ICON_FILES.icon512}`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${iconDir}/${ICON_FILES.maskable512}`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}

export function applyIdentityToHtml(html, { name, iconDir }) {
  const iconLinks =
    `<link rel="icon" type="image/png" href="${iconDir}/${ICON_FILES.favicon}" />\n` +
    `    <link rel="apple-touch-icon" href="${iconDir}/${ICON_FILES.appleTouch}" />`
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${name}</title>`)
    .replace(
      /<meta name="apple-mobile-web-app-title" content="[^"]*" \/>/,
      `<meta name="apple-mobile-web-app-title" content="${name}" />`,
    )
    .replace(/<link rel="icon"[^\n]*?" \/>/, iconLinks)
}

export function appIdentityPlugin(env = process.env) {
  const identity = getAppIdentity(resolveAppEnv(env))
  const manifest = JSON.stringify(buildManifest(identity), null, 2)
  return {
    name: 'app-identity',
    transformIndexHtml(html) {
      return applyIdentityToHtml(html, identity)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/manifest.json') return next()
        res.setHeader('Content-Type', 'application/manifest+json')
        res.end(manifest)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.json', source: manifest })
    },
  }
}
