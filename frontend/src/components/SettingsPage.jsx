import { memo, useCallback, useState } from 'react'
import supabase from '../supabaseClient'
import { apiFetch } from '../api'
import { SettingsLayout, SettingsSection, SettingsRow, SettingsInfo, Chevron } from './SettingsList'
import SettingsHeader from './SettingsHeader'
import Spinner from './ui/Spinner'
import { useIsMobile } from '../hooks/useIsMobile'
import { useInstallPrompt } from '../lib/installPrompt'
import { useReleaseNotes } from '../lib/releaseNotes'
import ReleaseNotesDialog from './ReleaseNotesDialog'
import ConnectedAppsDialog from './connect/ConnectedAppsDialog'
import { connectedAppsEnabled } from '../lib/connectedApps'
import { AddToHomeIcon, ChatIcon, CompassIcon, DownloadIcon, ExternalIcon, NotesIcon, PlugIcon, SignOutIcon } from './icons'

// Already running from the Home Screen (or as an installed desktop app):
// nothing to install.
function isInstalled() {
  try {
    return window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true
  } catch {
    return false
  }
}

function getInstallInstructions() {
  const ua = navigator.userAgent
  if (/iPad|iPhone|iPod/.test(ua)) {
    return 'In Safari, tap Share, then Add to Home Screen.'
  }
  if (/Android/.test(ua)) {
    return 'Open the browser menu and choose Add to Home Screen or Install app.'
  }
  if (/Chrome/.test(ua)) {
    return 'Click the install icon in the address bar.'
  }
  if (/Firefox/.test(ua)) {
    return 'Firefox can\'t install web apps. Open this page in Chrome or Edge to install it.'
  }
  return 'Look for Install or Add to Home Screen in the browser menu.'
}

function SettingsPage({ onLogout, session, onStartTour, onLibraryChanged, albums, collections, folders }) {
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [exportLoading, setExportLoading] = useState(false)
  const [exportError, setExportError] = useState('')
  const [notesOpen, setNotesOpen] = useState(false)
  const notes = useReleaseNotes(notesOpen)
  const closeNotes = useCallback(() => setNotesOpen(false), [])
  const [appsOpen, setAppsOpen] = useState(false)
  const closeApps = useCallback(() => setAppsOpen(false), [])
  const showConnectedApps = connectedAppsEnabled()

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

  const email = session?.user?.email
  const desktop = !useIsMobile()
  const installPrompt = useInstallPrompt()

  // Install: the browser's own prompt when it offers one. Without it, phones
  // get the Home Screen steps (iOS has no prompt); desktop shows nothing.
  let install = null
  if (!isInstalled()) {
    if (installPrompt.available) {
      install = (
        <SettingsRow
          aria-label="Install app"
          icon={<AddToHomeIcon />}
          title="Install Bummer"
          action="Install"
          trailing={<Chevron />}
          onClick={installPrompt.install}
        />
      )
    } else if (!desktop) {
      install = (
        <SettingsInfo
          icon={<AddToHomeIcon />}
          title="Install Bummer"
          subtitle={getInstallInstructions()}
        />
      )
    }
  }

  return (
    <SettingsLayout desktop={desktop}>
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        <div data-testid="settings-page" className={`flex flex-col ${desktop ? 'pb-10' : 'pb-4'}`}>
          <SettingsHeader
            albums={albums}
            tagCount={collections?.length ?? 0}
            folderCount={folders?.length ?? 0}
            email={email}
            desktop={desktop}
          />

          <div
            data-testid="settings-rows"
            className={desktop ? 'grid grid-cols-2 gap-x-12 px-8 pt-2' : 'flex flex-col px-4 pt-1'}
          >

            {install && <SettingsSection>{install}</SettingsSection>}

            <SettingsSection>
              <SettingsRow
                icon={<DownloadIcon />}
                title="Export library"
                action="Export"
                subtitle={exportError ? <span className="text-red-400">{exportError}</span> : 'Albums and tags as CSV and JSON'}
                trailing={exportLoading ? <Spinner size={16} label="Exporting" /> : <Chevron />}
                onClick={handleExport}
                disabled={exportLoading}
                busy={exportLoading}
              />
            </SettingsSection>

            {showConnectedApps && (
              <SettingsSection>
                <SettingsRow
                  icon={<PlugIcon />}
                  title="Connected apps"
                  action="Manage"
                  subtitle="Claude and other AI apps"
                  trailing={<Chevron />}
                  onClick={() => setAppsOpen(true)}
                />
              </SettingsSection>
            )}

            {onStartTour && (
              <SettingsSection>
                <SettingsRow
                  data-tour="help"
                  icon={<CompassIcon />}
                  title="Take the tour"
                  action="Start"
                  subtitle="A quick walk through the app"
                  trailing={<Chevron />}
                  onClick={onStartTour}
                />
              </SettingsSection>
            )}

            <SettingsSection>
              <SettingsRow
                icon={<NotesIcon />}
                title="Release notes"
                action="View"
                subtitle="What's new and what's next"
                trailing={<Chevron />}
                onClick={() => setNotesOpen(true)}
              />
            </SettingsSection>

            <SettingsSection>
              <SettingsRow
                icon={<ChatIcon />}
                title="Send feedback"
                subtitle="Ideas and bugs, on GitHub"
                trailing={<ExternalIcon />}
                href="https://github.com/toofanian/bummer/discussions"
              />
            </SettingsSection>

            <SettingsSection>
              <SettingsRow icon={<SignOutIcon />} title="Log out" action="Log out" trailing={<Chevron />} onClick={onLogout} />
            </SettingsSection>
          </div>

          <div
            data-testid="settings-footer"
            className={`flex items-center justify-between gap-4 pt-5 text-[13px] ${desktop ? 'px-8' : 'px-4'}`}
          >
            <p data-testid="settings-version" className="m-0 text-text-dim">
              Bummer · {__APP_VERSION__ === 'dev' ? 'development build' : `build ${__APP_VERSION__}`}
            </p>
            <button
              type="button"
              onClick={() => setDeleteModalOpen(true)}
              className="h-8 px-0 text-[13px] bg-transparent border-none text-red-400 [@media(prefers-color-scheme:light)]:text-red-700 hover:underline cursor-pointer"
            >
              Delete account
            </button>
          </div>
        </div>

        {notesOpen && (
          <ReleaseNotesDialog releases={notes.releases} roadmap={notes.roadmap} failed={notes.failed} desktop={desktop} onClose={closeNotes} />
        )}

        {appsOpen && <ConnectedAppsDialog session={session} desktop={desktop} onClose={closeApps} onLibraryChanged={onLibraryChanged} />}

        {deleteModalOpen && (
          <div
            className="fixed inset-0 z-[700] flex items-center justify-center bg-scrim p-5"
            onClick={(e) => { if (e.target === e.currentTarget && !deleting) closeDeleteModal() }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-account-title"
              className="bg-surface border border-border rounded-2xl p-5 max-w-sm w-full flex flex-col gap-3 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
            >
              <h2 id="delete-account-title" className="font-sans text-[17px] font-semibold normal-case tracking-normal text-text">Delete account?</h2>
              <p className="text-sm leading-relaxed text-text-dim">
                This permanently deletes your Bummer account and everything in it:
                your Spotify connection, tags, folders, ratings, play history and
                library snapshots. It can&apos;t be undone.
              </p>
              <label className="flex flex-col gap-1.5 text-sm text-text-dim">
                <span>Type <span className="font-semibold text-text">DELETE</span> to confirm</span>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="DELETE"
                  autoCapitalize="characters"
                  autoComplete="off"
                  className="!h-11 !px-3 !rounded-lg !text-[15px]"
                  autoFocus
                />
              </label>
              {deleteError && <p className="text-red-400 text-sm">{deleteError}</p>}
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDeleteConfirm}
                  disabled={confirmText !== 'DELETE' || deleting}
                  className="w-full h-11 text-[15px] font-semibold text-white bg-delete-red border-none rounded-lg hover:bg-delete-red hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {deleting ? 'Deleting\u2026' : 'Permanently delete'}
                </button>
                <button
                  type="button"
                  onClick={closeDeleteModal}
                  disabled={deleting}
                  className="w-full h-11 text-[15px] font-semibold text-text bg-surface-2 border-none rounded-lg hover:bg-selected disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </SettingsLayout>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(SettingsPage)
