import { useCallback, useEffect, useState } from 'react'
import BottomSheet from '../library/BottomSheet'
import { DesktopPanel } from '../ReleaseNotesDialog'
import Spinner from '../ui/Spinner'
import { CheckIcon, CopyIcon } from '../icons'
import { AppMark } from './ConsentScreen'
import {
  loadChanges,
  loadGrants,
  relativeTime,
  revokeGrant,
  serverUrl,
  undoChange,
} from '../../lib/connectedApps'

// Settings → Connected apps (#453): the server URL to add to an AI app, the
// apps that can reach the library (Disconnect), and the changes they made
// (Undo). Bottom sheet on phones, centered panel on desktop, like Release notes.
export default function ConnectedAppsDialog({ session, desktop, onClose, onLibraryChanged }) {
  const body = <ConnectedApps session={session} onLibraryChanged={onLibraryChanged} />
  if (!desktop) {
    return (
      <BottomSheet title="Connected apps" onClose={onClose}>
        <div className="px-3 pt-3 pb-4">{body}</div>
      </BottomSheet>
    )
  }
  return (
    <DesktopPanel title="Connected apps" labelId="connected-apps-title" onClose={onClose}>
      {body}
    </DesktopPanel>
  )
}

export function ConnectedApps({ session, onLibraryChanged }) {
  const [grants, setGrants] = useState(null)
  const [grantsFailed, setGrantsFailed] = useState(false)
  const [changes, setChanges] = useState(null)
  const [changesFailed, setChangesFailed] = useState(false)

  const refreshChanges = useCallback(() => {
    onLibraryChanged?.()
    loadChanges(session).then(c => { setChanges(c); setChangesFailed(false) }).catch(() => setChangesFailed(true))
  }, [session, onLibraryChanged])

  useEffect(() => {
    let cancelled = false
    loadGrants()
      .then(g => { if (!cancelled) setGrants(g) })
      .catch(() => { if (!cancelled) { setGrants([]); setGrantsFailed(true) } })
    loadChanges(session)
      .then(c => { if (!cancelled) setChanges(c) })
      .catch(() => { if (!cancelled) setChangesFailed(true) })
    return () => { cancelled = true }
  }, [session])

  const names = Object.fromEntries((grants ?? []).map(g => [g.client.id, g.client.name]))

  return (
    <div className="flex flex-col gap-6">
      <ServerUrl />

      <section className="flex flex-col gap-2" aria-labelledby="ca-apps">
        <SectionLabel id="ca-apps">Apps</SectionLabel>
        {grants === null ? (
          <Loading label="Loading apps" />
        ) : grantsFailed ? (
          <Empty>Couldn&apos;t load apps.</Empty>
        ) : grants.length === 0 ? (
          <Empty>No apps connected</Empty>
        ) : (
          <ul className="m-0 p-0 list-none rounded-xl bg-surface-2 divide-y divide-border overflow-hidden">
            {grants.map(g => (
              <GrantRow key={g.client.id} grant={g} onRevoked={id => setGrants(prev => prev.filter(x => x.client.id !== id))} />
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="ca-changes">
        <SectionLabel id="ca-changes">Changes</SectionLabel>
        {changes === null && !changesFailed ? (
          <Loading label="Loading changes" />
        ) : changesFailed ? (
          <Empty>Couldn&apos;t load changes.</Empty>
        ) : changes.length === 0 ? (
          <Empty>No changes yet</Empty>
        ) : (
          <ol className="m-0 p-0 list-none rounded-xl bg-surface-2 divide-y divide-border overflow-hidden">
            {changes.map(c => (
              <ChangeRow
                key={c.id}
                change={c}
                appName={c.client_name || names[c.client_id] || 'An app'}
                session={session}
                onUndone={refreshChanges}
              />
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

function ServerUrl() {
  const url = serverUrl()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(t)
  }, [copied])
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch { /* clipboard blocked: the URL can still be selected */ }
  }
  return (
    <section className="flex flex-col gap-2" aria-labelledby="ca-url">
      <SectionLabel id="ca-url">Server URL</SectionLabel>
      <div className="flex items-center gap-2 rounded-xl bg-surface-2 pl-4 pr-1.5 h-12">
        <span data-testid="mcp-server-url" className="flex-1 min-w-0 truncate font-mono text-[13px] text-text select-all">{url}</span>
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? 'Copied' : 'Copy server URL'}
          className={`h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border-none text-[13px] font-semibold transition-colors duration-150 ${copied ? 'bg-accent text-on-accent' : 'bg-surface text-text hover:bg-selected'}`}
        >
          {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </section>
  )
}

function GrantRow({ grant, onRevoked }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function disconnect() {
    setBusy(true)
    setFailed(false)
    try {
      await revokeGrant(grant.client.id)
      onRevoked(grant.client.id)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  return (
    <li data-testid="connected-app" className="flex items-center gap-3 px-3 py-3">
      <AppMark client={grant.client} size={40} />
      <span className="flex-1 min-w-0 flex flex-col">
        <span className="font-display text-[19px] leading-tight font-semibold uppercase tracking-[0.03em] truncate">{grant.client.name}</span>
        <span className="text-[13px] text-text-dim">
          {failed ? <span className="text-red-400">Couldn&apos;t disconnect.</span> : `Connected ${sinceLabel(grant.granted_at)}`}
        </span>
      </span>
      <button
        type="button"
        onClick={disconnect}
        disabled={busy}
        className="h-8 px-3 inline-flex items-center rounded-lg border border-border bg-transparent text-[13px] font-semibold text-red-400 [@media(prefers-color-scheme:light)]:text-red-700 hover:border-hover-border disabled:opacity-60"
      >
        {busy ? <Spinner size={14} label="Disconnecting" /> : 'Disconnect'}
      </button>
    </li>
  )
}

function ChangeRow({ change, appName, session, onUndone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const undone = Boolean(change.undone_at)
  async function undo() {
    setBusy(true)
    setError('')
    try {
      await undoChange(session, change.id)
      onUndone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <li data-testid="ai-change" className="flex items-center gap-3 px-4 py-3">
      <span className="flex-1 min-w-0 flex flex-col">
        <span className={`text-[15px] leading-snug ${undone ? 'text-text-dim line-through decoration-text-dim/60' : 'text-text'}`}>{change.summary}</span>
        <span className="text-[13px] text-text-dim">
          {error ? <span className="text-red-400">{error}</span> : `${appName} · ${relativeTime(change.created_at)}`}
        </span>
      </span>
      {undone ? (
        <span className="text-[13px] font-semibold text-text-dim">Undone</span>
      ) : (
        <button
          type="button"
          onClick={undo}
          disabled={busy}
          aria-label={`Undo: ${change.summary}`}
          className="h-8 px-3 inline-flex items-center rounded-lg border border-border bg-transparent text-[13px] font-semibold text-text hover:border-hover-border disabled:opacity-60"
        >
          {busy ? <Spinner size={14} label="Undoing" /> : 'Undo'}
        </button>
      )}
    </li>
  )
}

// "just now", "5 min ago", "yesterday"; dates keep their capital.
function sinceLabel(iso) {
  const r = relativeTime(iso)
  return /^[A-Z][a-z]{2} \d/.test(r) ? r : r.toLowerCase()
}

function SectionLabel({ id, children }) {
  return <h3 id={id} className="m-0 px-1 font-sans text-[13px] font-semibold normal-case tracking-normal text-text-dim">{children}</h3>
}

function Loading({ label }) {
  return <div className="flex justify-center py-6"><Spinner size={16} label={label} /></div>
}

function Empty({ children }) {
  return <p className="m-0 rounded-xl bg-surface-2 px-4 py-4 text-[14px] text-text-dim">{children}</p>
}
