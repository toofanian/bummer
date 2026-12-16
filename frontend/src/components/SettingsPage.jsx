import { memo, useState } from 'react'
import supabase from '../supabaseClient'
import { apiFetch } from '../api'
import { demoActive } from '../demo/install'
import DemoSettings from '../demo/DemoSettings'

function getInstallInstructions() {
  const ua = navigator.userAgent
  if (/iPad|iPhone|iPod/.test(ua)) {
    return 'In Safari, tap the Share button then "Add to Home Screen".'
  }
  if (/Android/.test(ua)) {
    return 'Tap the browser menu (three dots) and select "Add to Home Screen" or "Install App".'
  }
  if (/Chrome/.test(ua)) {
    return 'Click the install icon in your browser\'s address bar.'
  }
  if (/Firefox/.test(ua)) {
    return 'Firefox doesn\'t support PWA install yet. Try opening this page in Chrome or Edge.'
  }
  return 'Look for an "Install" or "Add to Home Screen" option in your browser\'s menu.'
}

function SettingsPage({ onLogout, session }) {
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [exportLoading, setExportLoading] = useState(false)
  const [exportError, setExportError] = useState('')

  async function handleExport() {
    setExportLoading(true)
    setExportError('')
    try {
      const res = await apiFetch('/export', {}, session)
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'bummer-export.zip'
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      setExportError('Export failed.')
    } finally {
      setExportLoading(false)
    }
  }

  async function handleDeleteConfirm() {
    setDeleting(true)
    setDeleteError('')
    try {
      const res = await apiFetch('/auth/account', { method: 'DELETE' }, session)
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.detail ?? 'Failed to delete account')
      }
      localStorage.clear()
      await supabase.auth.signOut()
      window.location.assign('/')
    } catch (err) {
      setDeleteError(err.message)
      setDeleting(false)
    }
  }

  function closeDeleteModal() {
    setDeleteModalOpen(false)
    setConfirmText('')
    setDeleteError('')
  }

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
      <div className="max-w-lg mx-auto px-4 py-6 flex flex-col gap-6">
        {__DEMO_MODE__ && demoActive() && <DemoSettings />}
        <section className="flex flex-col gap-2">
          <h2 className="font-mono text-[11px] font-semibold text-text-dim uppercase tracking-[0.14em] pb-1 border-b border-accent">Install App</h2>
          <p className="text-sm text-text">
            Bummer works best as an installed app. {getInstallInstructions()}
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-mono text-[11px] font-semibold text-text-dim uppercase tracking-[0.14em] pb-1 border-b border-accent">Feedback</h2>
          <a
            href="https://github.com/toofanian/bummer/discussions"
            target="_blank"
            rel="noopener noreferrer"
            className="block text-sm text-text bg-surface-2 border border-border rounded-[3px] px-4 py-3 no-underline hover:bg-hover transition-colors duration-150"
          >
            Send Feedback
          </a>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-mono text-[11px] font-semibold text-text-dim uppercase tracking-[0.14em] pb-1 border-b border-accent">Export</h2>
          <p className="text-sm text-text-dim">
            Download your library and tags as CSV and JSON.
          </p>
          <button
            onClick={handleExport}
            disabled={exportLoading}
            className="text-left text-sm text-text bg-surface-2 border border-border rounded-[3px] px-4 py-3 cursor-pointer hover:bg-hover transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {exportLoading ? 'Downloading\u2026' : 'Download Export'}
          </button>
          {exportError && <p className="text-red-400 text-sm">{exportError}</p>}
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-mono text-[11px] font-semibold text-text-dim uppercase tracking-[0.14em] pb-1 border-b border-accent">Account</h2>
          <button
            onClick={onLogout}
            className="text-left text-sm text-text bg-surface-2 border border-border rounded-[3px] px-4 py-3 cursor-pointer hover:bg-hover transition-colors duration-150"
          >
            Log Out
          </button>
          <button
            onClick={() => setDeleteModalOpen(true)}
            className="text-left text-sm text-red-400 bg-surface-2 border border-border rounded-[3px] px-4 py-3 cursor-pointer hover:bg-hover transition-colors duration-150"
          >
            Delete account
          </button>
        </section>

        <p className="text-center text-[10px] text-text-dim opacity-40 pt-4">{__APP_VERSION__}</p>
      </div>

      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => { if (e.target === e.currentTarget) closeDeleteModal() }}
        >
          <div className="bg-surface border border-border rounded-[3px] p-6 max-w-md w-full flex flex-col gap-4">
            <h2 className="font-display font-normal text-[22px] uppercase tracking-[0.02em] text-text">Delete account?</h2>
            <p className="text-sm text-text-dim">
              This will permanently delete your Bummer account and all associated data —
              your Spotify tokens, tags, folders, ratings, play history, and library
              snapshots. This cannot be undone.
            </p>
            <p className="text-sm text-text-dim">
              Type <span className="font-mono text-text">DELETE</span> to confirm:
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              className="bg-surface-2 rounded-[3px] px-3 py-2 text-text border border-border focus:outline-none focus:border-accent font-mono text-sm"
              autoFocus
            />
            {deleteError && <p className="text-red-400 text-sm">{deleteError}</p>}
            <div className="flex gap-3 justify-end">
              <button
                onClick={closeDeleteModal}
                disabled={deleting}
                className="px-4 py-2 text-sm text-text bg-transparent border border-border rounded hover:bg-hover transition-colors duration-150 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirm}
                disabled={confirmText !== 'DELETE' || deleting}
                className="px-4 py-2 text-sm text-white bg-red-600 border-none rounded hover:bg-red-500 transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deleting ? 'Deleting\u2026' : 'Permanently delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(SettingsPage)
