// Connected apps (#453): a user's own AI app (Claude or any MCP client)
// reading and organizing their library through Bummer's MCP server.
//
// Off unless the build sets VITE_MCP_ENABLED=true (with the backend's
// MCP_ENABLED). Demo builds show it so previews can be reviewed.

import supabase from '../supabaseClient'
import { apiFetch } from '../api'
import { demoActive } from '../demo/install'

export function connectedAppsEnabled() {
  if (import.meta.env.VITE_MCP_ENABLED === 'true') return true
  return Boolean(__DEMO_MODE__ && demoActive())
}

// Supabase's OAuth server sends the user to <site>/oauth/consent with an
// authorization_id. The parameter alone also opens it (previews are served
// from a single path).
export function consentAuthorizationId(location = window.location) {
  const id = new URLSearchParams(location.search).get('authorization_id')
  if (!id) return null
  return id
}

export function isConsentPath(location = window.location) {
  return location.pathname === '/oauth/consent' || consentAuthorizationId(location) !== null
}

// The MCP endpoint, as an AI app's "Add connector" asks for it.
export function serverUrl(origin = window.location.origin) {
  return `${origin}/api/mcp`
}

export function oauthApi() {
  return supabase.auth.oauth
}

export async function loadGrants() {
  const { data, error } = await oauthApi().listGrants()
  if (error) throw error
  return data ?? []
}

export async function revokeGrant(clientId) {
  const { error } = await oauthApi().revokeGrant({ clientId })
  if (error) throw error
}

export async function loadChanges(session) {
  const res = await apiFetch('/mcp/changes', {}, session)
  if (!res.ok) throw new Error('changes')
  const data = await res.json()
  return data.changes ?? []
}

export async function undoChange(session, id) {
  const res = await apiFetch(`/mcp/changes/${id}/undo`, { method: 'POST' }, session)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || 'Couldn\u2019t undo that.')
  return data
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// "Just now", "5 min ago", "3 h ago", "Yesterday", then a date.
export function relativeTime(iso, now = Date.now()) {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  const diff = Math.max(0, now - t)
  if (diff < MINUTE) return 'Just now'
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`
  if (diff < DAY) return `${Math.floor(diff / HOUR)} h ago`
  if (diff < 2 * DAY) return 'Yesterday'
  const d = new Date(t)
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  return d.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })
}

export function hostOf(uri) {
  try { return new URL(uri).host } catch { return '' }
}
