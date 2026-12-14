// Demo mode gate.
//
// Demo mode replaces the login and every backend call with a fake account and
// seeded data that live only in the browser. It must never reach staging (the
// `rc` branch) or production, so it is gated twice:
//
// 1. At build time (vite.config.js -> __DEMO_MODE__): only a Vercel *preview*
//    build with VITE_DEMO_MODE=true, and never the rc/production branches. In
//    any other build the demo code is dead and dropped from the bundle.
// 2. At run time: only on *.vercel.app preview hosts or localhost, never on
//    the thedeathofshuffle.com domains or the rc/production branch URLs.
//
// This file is plain ESM with no browser dependencies: vite.config.js imports it.

const BLOCKED_BRANCHES = new Set(['rc', 'production'])

export function demoBuildEnabled(env = {}) {
  if (env.VITE_DEMO_MODE !== 'true') return false
  // Not on Vercel at all: a local dev or test build. Production builds only
  // happen on Vercel, so the flag alone is enough here.
  if (env.VERCEL !== '1') return true
  if (env.VERCEL_ENV !== 'preview') return false
  return !BLOCKED_BRANCHES.has(env.VERCEL_GIT_COMMIT_REF)
}

export function demoHostAllowed(hostname = '') {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true
  if (!hostname.endsWith('.vercel.app')) return false
  // Branch URLs look like <project>-git-<branch>-<team>.vercel.app.
  return !/-git-(rc|production)-/.test(hostname)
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
