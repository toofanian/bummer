import { memo, useCallback, useState } from 'react'
import supabase from '../supabaseClient'
import { apiFetch } from '../api'
import { SettingsTiles, SettingsGroup, SettingsTile } from './SettingsTiles'
import ServiceLogo from './ServiceLogo'
import SettingsHeader from './SettingsHeader'
import { useIsMobile } from '../hooks/useIsMobile'
import { useReleaseNotes } from '../lib/releaseNotes'
import ReleaseNotesDialog from './ReleaseNotesDialog'
import HowItWorksDialog from './HowItWorksDialog'
import ExportSheet from './ExportSheet'
import { ChatIcon, CompassIcon, DownloadIcon, NotesIcon, QuestionIcon, SignOutIcon, SpeakerIcon, TrashIcon } from './icons'

// Streaming service (#433): connect one, or disconnect Spotify (asked twice;
// the library and tags stay). Connected shows the service's own logo (#493).
function ServiceTile({ connected, onConnect, onDisconnect, desktop }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!connected) {
    return <SettingsTile desktop={desktop} icon={<SpeakerIcon />} title="Streaming service" subtitle="Not connected" onClick={onConnect} />
  }
  if (confirming) {
    return (
      <SettingsTile desktop={desktop} icon={<SpeakerIcon />} title="Streaming service">
        <button
          type="button"
          disabled={busy}
          onClick={async () => { setBusy(true); try { await onDisconnect() } finally { setBusy(false) } }}
          className="h-8 px-3 rounded border-none bg-surface-2 text-[13px] font-semibold text-red-400 [@media(prefers-color-scheme:light)]:text-red-700 cursor-pointer disabled:opacity-60"
        >
          Disconnect
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirming(false)}
          className="h-8 px-2 rounded border-none bg-transparent text-[13px] font-semibold text-text cursor-pointer"
        >
          Keep
        </button>
      </SettingsTile>
    )
  }
  return (
    <SettingsTile
      desktop={desktop}
      icon={<SpeakerIcon />}
      title="Streaming service"
      subtitle={(
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <ServiceLogo service="spotify" />
          <span className="flex items-center gap-1.5 text-[12px] text-text-dim">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-accent" />
            Connected
          </span>
        </span>
      )}
      onClick={() => setConfirming(true)}
    />
  )
}

function SettingsPage({ onLogout, session, onStartTour, albums, collections, serviceConnected, onConnectService, onDisconnectService }) {
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [exportOpen, setExportOpen] = useState(false)
  const closeExport = useCallback(() => setExportOpen(false), [])
  const [notesOpen, setNotesOpen] = useState(false)
  const notes = useReleaseNotes(notesOpen)
  const closeNotes = useCallback(() => setNotesOpen(false), [])
  const [howOpen, setHowOpen] = useState(false)
  const closeHow = useCallback(() => setHowOpen(false), [])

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

  return (
    <>
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        <div data-testid="settings-page" className={`flex flex-col ${desktop ? 'pb-10' : 'pb-4'}`}>
          <SettingsHeader
            albums={albums}
            email={email}
            desktop={desktop}
          />

          <SettingsTiles data-testid="settings-tiles" desktop={desktop}>
            <SettingsGroup desktop={desktop}>
              {(serviceConnected ? onDisconnectService : onConnectService) && (
                <ServiceTile desktop={desktop} connected={!!serviceConnected} onConnect={onConnectService} onDisconnect={onDisconnectService} />
              )}
              <SettingsTile
                desktop={desktop}
                icon={<DownloadIcon />}
                title="Export library"
                subtitle="Albums and tags as one JSON file"
                onClick={() => setExportOpen(true)}
              />
            </SettingsGroup>

            <SettingsGroup desktop={desktop}>
              {onStartTour && (
                <SettingsTile
                  desktop={desktop}
                  data-tour="help"
                  icon={<CompassIcon />}
                  title="Take the tour"
                  subtitle="A quick walk through the app"
                  onClick={onStartTour}
                />
              )}
              <SettingsTile
                desktop={desktop}
                icon={<NotesIcon />}
                title="Release notes"
                subtitle="What's new and what's next"
                onClick={() => setNotesOpen(true)}
              />
              <SettingsTile
                desktop={desktop}
                icon={<QuestionIcon />}
                title="How it works"
                subtitle="Plays, Home, genres and more"
                onClick={() => setHowOpen(true)}
              />
              <SettingsTile
                desktop={desktop}
                icon={<ChatIcon />}
                title="Send feedback"
                subtitle="Ideas and bugs, on GitHub"
                href="https://github.com/toofanian/bummer/discussions"
              />
            </SettingsGroup>

            <SettingsGroup desktop={desktop}>
              <SettingsTile desktop={desktop} icon={<SignOutIcon />} title="Log out" onClick={onLogout} />
              <SettingsTile desktop={desktop} danger icon={<TrashIcon />} title="Delete account" onClick={() => setDeleteModalOpen(true)} />
            </SettingsGroup>
          </SettingsTiles>

          <div
            data-testid="settings-footer"
            className={`flex items-center justify-between gap-4 pt-5 text-[13px] ${desktop ? 'px-8' : 'px-4'}`}
          >
            <p data-testid="settings-version" className="m-0 text-text-dim">
              Bummer · {__APP_VERSION__ === 'dev' ? 'development build' : `build ${__APP_VERSION__}`}
            </p>
          </div>
        </div>

        {exportOpen && (
          <ExportSheet
            session={session}
            albumCount={albums?.length ?? 0}
            tagCount={collections?.length ?? 0}
            desktop={desktop}
            onClose={closeExport}
          />
        )}

        {notesOpen && (
          <ReleaseNotesDialog releases={notes.releases} roadmap={notes.roadmap} beta={notes.beta} failed={notes.failed} desktop={desktop} onClose={closeNotes} />
        )}

        {howOpen && <HowItWorksDialog desktop={desktop} onClose={closeHow} />}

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
    </>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(SettingsPage)
