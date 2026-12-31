// Pure helpers for the Spotify setup wizard (#239): step list, Client ID
// parsing, redirect URI choice and saved progress. Nothing here talks to the
// network; the wizard component does that.

// Must be in `Step` in backend/routers/onboarding.py, which also keeps the
// older names for clients that haven't updated.
export const STEPS = ['why', 'login', 'create', 'client_id', 'connect']

// Steps saved before Spotify's form went on one screen (#433). The old Test
// step is gone: a connection is checked as soon as Spotify sends you back.
const OLD_STEPS = { details: 'create', redirect: 'create', save: 'create' }

function knownStep(step) {
  const s = OLD_STEPS[step] ?? step
  return STEPS.includes(s) ? s : null
}

export const DASHBOARD_URL = 'https://developer.spotify.com/dashboard'
export const CREATE_APP_URL = 'https://developer.spotify.com/dashboard/create'
export const APP_NAME = 'Bummer'

const CLIENT_ID_RE = /^[0-9a-f]{32}$/
const ID_IN_TEXT_RE = /(?:^|[^0-9a-f])([0-9a-f]{32})(?:[^0-9a-f]|$)/

// Spaces of every kind, zero-width characters, BOM, and quotes that sneak in
// when copying from a web page or a notes app.
const JUNK_RE = /[\s\u200B-\u200D\u2060\uFEFF"'`\u2018\u2019\u201C\u201D]/g

export function parseClientId(raw) {
  const text = String(raw ?? '').trim().toLowerCase()
  if (!text) return { value: null, error: 'Paste your Client ID.' }

  if (/callback|redirect/.test(text)) {
    return {
      value: null,
      error: "That's the redirect URI. Paste the Client ID from your app's page instead.",
    }
  }

  // A dashboard URL (.../dashboard/<client id>) or a paste that includes the
  // "Client ID" label: take the 32-character ID out of it.
  const found = text.match(ID_IN_TEXT_RE)
  if (found && (text.includes('/') || /client\s*id/.test(text))) {
    return { value: found[1], error: null }
  }
  if (/^https?:\/\//.test(text) || text.includes('spotify.com')) {
    return {
      value: null,
      error: "That's a link, not a Client ID. Open your app on the dashboard and copy the Client ID shown there.",
    }
  }

  const cleaned = text.replace(/^client\s*id[:\s]*/, '').replace(JUNK_RE, '')
  if (CLIENT_ID_RE.test(cleaned)) return { value: cleaned, error: null }

  if (/[^0-9a-f]/.test(cleaned)) {
    return {
      value: null,
      error: 'A Client ID only has the characters 0-9 and a-f. Copy it again with the copy button next to it.',
    }
  }
  if (cleaned.length < 32) {
    return {
      value: null,
      error: `A Client ID is 32 characters; this is ${cleaned.length}. Part of it may be missing.`,
    }
  }
  return {
    value: null,
    error: `That's too long: a Client ID is 32 characters; this is ${cleaned.length}.`,
  }
}

export function redirectUriFor({ preview, demo, redirectUri, prodOrigin }) {
  // The demo shows what a real user on production sees.
  if (demo) return `${prodOrigin}/auth/spotify/callback`
  // Real previews go through the prod callback proxy (backend/routers/auth_proxy.py).
  if (preview) return `${prodOrigin}/api/auth/callback-proxy`
  return redirectUri
}

const LOCAL_KEY = 'bummer_onboarding'

export function loadLocalProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(LOCAL_KEY))
    const step = knownStep(data?.step)
    if (!step) return null
    return { step, clientId: data.clientId ?? null, updatedAt: Number(data.updatedAt) || 0 }
  } catch {
    return null
  }
}

export function saveLocalProgress({ step, clientId = null }, now = Date.now()) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ step, clientId, updatedAt: now }))
  } catch { /* storage blocked: the server copy still works */ }
}

export function clearLocalProgress() {
  try { localStorage.removeItem(LOCAL_KEY) } catch { /* ignore */ }
}

// Local progress vs. the server's copy: whichever moved last wins, so a user
// who went ahead on their computer resumes there on their phone, and back.
export function pickNewerProgress(local, server) {
  const serverStep = knownStep(server?.step)
  const serverProgress = serverStep
    ? { step: serverStep, clientId: server.client_id ?? null, updatedAt: Date.parse(server.updated_at) || 0 }
    : null
  if (!serverProgress) return local ?? null
  if (!local) return serverProgress
  return serverProgress.updatedAt > local.updatedAt ? serverProgress : local
}

const CALLBACK_ERRORS = {
  access_denied:
    'You cancelled on the Spotify page. Bummer needs these permissions to read your library and control playback. Try again when you are ready.',
  invalid_scope: 'Spotify rejected the permissions Bummer asked for. Try again; if it keeps happening, let us know.',
  server_error: 'Spotify had a problem on its side. Wait a moment and try again.',
  temporarily_unavailable: 'Spotify is busy right now. Wait a moment and try again.',
  state_mismatch: "That sign-in didn't start from this page, so Bummer ignored it for your safety. Connect again.",
  exchange_failed: "Spotify sent you back, but Bummer couldn't finish signing in. Connect again.",
}

export function callbackError(code) {
  return CALLBACK_ERRORS[code] ?? 'Spotify returned an error. Try connecting again.'
}
