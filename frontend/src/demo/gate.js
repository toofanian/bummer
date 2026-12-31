// Demo mode gate.
//
// Demo mode replaces the login and every backend call with a fake account and
// seeded data that live only in the browser. Previews open straight into it.
// Beta (the `rc` branch, staging) has it opt-in only (#418): the app opens in
// the real account and the secret menu switches to the demo and back
// (betaDemo.js). It must never reach production, so it is gated twice:
//
// 1. At build time (vite.config.js -> __DEMO_MODE__, __DEMO_BETA__): only a
//    Vercel *preview* build with VITE_DEMO_MODE=true: default-on for feature
//    branches, opt-in for rc, never for production. In any other build the
//    demo code is dead and dropped from the bundle.
// 2. At run time: previews only on *.vercel.app preview hosts or localhost;
//    beta only on staging.thedeathofshuffle.com, the rc branch URL or
//    localhost. Never on thedeathofshuffle.com or the production branch URL.
//
// This file is plain ESM with no browser dependencies: vite.config.js imports it.

const BLOCKED_BRANCHES = new Set(['rc', 'production'])

const VERCEL_VARS = ['VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'VERCEL_GIT_COMMIT_REF']

export function demoBuildEnabled(env = {}) {
  if (env.VITE_DEMO_MODE !== 'true') return false
  // A local dev or test build has no Vercel variables at all. Anything else
  // is treated as a Vercel build and must prove it is a feature-branch preview,
  // so a build with missing variables fails closed.
  if (!VERCEL_VARS.some(k => env[k] !== undefined)) return true
  if (env.VERCEL !== '1' || env.VERCEL_ENV !== 'preview') return false
  // rc is a preview deploy that overrides VITE_VERCEL_ENV to a non-preview value.
  if (env.VITE_VERCEL_ENV !== undefined && env.VITE_VERCEL_ENV !== 'preview') return false
  const branch = (env.VERCEL_GIT_COMMIT_REF ?? '').trim().toLowerCase()
  return branch !== '' && !BLOCKED_BRANCHES.has(branch)
}

// rc: the demo code is built in, but only runs once picked in the secret menu.
export function demoBetaBuild(env = {}) {
  const local = !VERCEL_VARS.some(k => env[k] !== undefined)
  if (local) return env.VITE_DEMO_MODE === 'beta'
  if (env.VITE_DEMO_MODE !== 'true') return false
  if (env.VERCEL !== '1' || env.VERCEL_ENV !== 'preview') return false
  return (env.VERCEL_GIT_COMMIT_REF ?? '').trim().toLowerCase() === 'rc'
}

export function demoBetaHostAllowed(hostname = '') {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true
  if (hostname === 'staging.thedeathofshuffle.com') return true
  return /^[a-z0-9-]+-git-rc-[a-z0-9-]+\.vercel\.app$/.test(hostname)
}

export function demoHostAllowed(hostname = '') {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true
  if (!hostname.endsWith('.vercel.app')) return false
  // Branch URLs look like <project>-git-<branch>-<team>.vercel.app.
  return !/-git-(rc|production)-/.test(hostname)
}

const OPT_OUT_KEY = 'bummer_demo_off'
// Beta: set (in sessionStorage) by the secret menu once the real account is
// put aside. URL parameters never turn the beta demo on.
export const BETA_DEMO_KEY = 'bummer_demo_on'

export function resolveDemoActive({ built, beta = false, hostname, search = '', storage }) {
  if (beta) {
    if (!built || !demoBetaHostAllowed(hostname)) return false
    try { return storage?.getItem(BETA_DEMO_KEY) === '1' } catch { return false }
  }
  if (!built || !demoHostAllowed(hostname)) return false
  const param = new URLSearchParams(search).get('demo')
  try {
    if (param === 'off') storage?.setItem(OPT_OUT_KEY, '1')
    if (param === 'on' || param === 'onboarding' || param === 'new') storage?.removeItem(OPT_OUT_KEY)
    return storage?.getItem(OPT_OUT_KEY) !== '1'
  } catch {
    return param !== 'off'
  }
}
