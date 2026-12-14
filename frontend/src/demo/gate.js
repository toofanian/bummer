// Demo mode gate.
//
// Demo mode replaces the login and every backend call with a fake account and
// seeded data that live only in the browser. It must never reach staging (the
// `beta` branch) or production, so it is gated twice:
//
// 1. At build time (vite.config.js -> __DEMO_MODE__): only a Vercel *preview*
//    build with VITE_DEMO_MODE=true, and never the beta/production branches. In
//    any other build the demo code is dead and dropped from the bundle.
// 2. At run time: only on *.vercel.app preview hosts or localhost, never on
//    the thedeathofshuffle.com domains or the beta/production branch URLs.
//
// `rc` (the old name of the beta branch) stays blocked too, so a leftover rc
// deploy can never build or serve demo mode.
//
// This file is plain ESM with no browser dependencies: vite.config.js imports it.

const BLOCKED_BRANCHES = new Set(['beta', 'rc', 'production'])

const VERCEL_VARS = ['VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'VERCEL_GIT_COMMIT_REF']

export function demoBuildEnabled(env = {}) {
  if (env.VITE_DEMO_MODE !== 'true') return false
  // A local dev or test build has no Vercel variables at all. Anything else
  // is treated as a Vercel build and must prove it is a feature-branch preview,
  // so a build with missing variables fails closed.
  if (!VERCEL_VARS.some(k => env[k] !== undefined)) return true
  if (env.VERCEL !== '1' || env.VERCEL_ENV !== 'preview') return false
  // beta is a preview deploy that overrides VITE_VERCEL_ENV to a non-preview value.
  if (env.VITE_VERCEL_ENV !== undefined && env.VITE_VERCEL_ENV !== 'preview') return false
  const branch = (env.VERCEL_GIT_COMMIT_REF ?? '').trim().toLowerCase()
  return branch !== '' && !BLOCKED_BRANCHES.has(branch)
}

export function demoHostAllowed(hostname = '') {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true
  if (!hostname.endsWith('.vercel.app')) return false
  // Branch URLs look like <project>-git-<branch>-<team>.vercel.app.
  return !/-git-(beta|rc|production)-/.test(hostname)
}

const OPT_OUT_KEY = 'bummer_demo_off'

export function resolveDemoActive({ built, hostname, search = '', storage }) {
  if (!built || !demoHostAllowed(hostname)) return false
  const param = new URLSearchParams(search).get('demo')
  try {
    if (param === 'off') storage?.setItem(OPT_OUT_KEY, '1')
    if (param === 'on' || param === 'onboarding') storage?.removeItem(OPT_OUT_KEY)
    return storage?.getItem(OPT_OUT_KEY) !== '1'
  } catch {
    return param !== 'off'
  }
}
