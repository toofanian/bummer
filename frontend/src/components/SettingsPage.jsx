import { memo, useCallback, useState } from 'react'
import supabase from '../supabaseClient'
import { apiFetch } from '../api'
import { SettingsLayout, SettingsSection, SettingsRow, SettingsInfo, DesktopRow, Chevron } from './SettingsList'
import SettingsHeader from './SettingsHeader'
import { useIsMobile } from '../hooks/useIsMobile'
import { useInstallPrompt } from '../lib/installPrompt'
import { useReleaseNotes } from '../lib/releaseNotes'
import ReleaseNotesDialog from './ReleaseNotesDialog'
import HowItWorksDialog from './HowItWorksDialog'
import ExportSheet from './ExportSheet'
import { AddToHomeIcon, ChatIcon, CompassIcon, DownloadIcon, ExternalIcon, NotesIcon, PulseIcon, QuestionIcon, SignOutIcon, SpeakerIcon } from './icons'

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

// Streaming service (#433): connect one, or disconnect Spotify (asked twice;
// the library and tags stay).
function ServiceRow({ connected, onConnect, onDisconnect }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!connected) {
    return (
      <SettingsRow
        icon={<SpeakerIcon />}
        title="Streaming service"
        subtitle="Not connected"
        action="Connect"
        trailing={<Chevron />}
        onClick={onConnect}
      />
    )
  }
  if (confirming) {
    return (
      <DesktopRow icon={<SpeakerIcon />} title="Streaming service" subtitle="Spotify">
        <button
          type="button"
          disabled={busy}
          onClick={async () => { setBusy(true); try { await onDisconnect() } finally { setBusy(false) } }}
          className="min-h-9 px-3 rounded-lg border-none bg-surface-2 text-sm font-semibold text-red-400 [@media(prefers-color-scheme:light)]:text-red-700 cursor-pointer disabled:opacity-60"
        >
          Disconnect
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirming(false)}
          className="min-h-9 px-3 rounded-lg border-none bg-transparent text-sm font-semibold text-text cursor-pointer"
        >
          Keep
        </button>
      </DesktopRow>
    )
  }
  return (
    <SettingsRow
      icon={<SpeakerIcon />}
      title="Streaming service"
      subtitle="Spotify"
      action="Disconnect"
      trailing={<Chevron />}
      onClick={() => setConfirming(true)}
    />
  )
}

function SettingsPage({ onLogout, session, onStartTour, albums, collections, serviceConnected, onConnectService, onDisconnectService, onOpenHealth }) {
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
            email={email}
            desktop={desktop}
          />

          <div
            data-testid="settings-rows"
            className={desktop ? 'grid grid-cols-2 gap-x-12 px-8 pt-2' : 'flex flex-col px-4 pt-1'}
          >

            {install && <SettingsSection>{install}</SettingsSection>}

            {(serviceConnected ? onDisconnectService : onConnectService) && (
              <SettingsSection>
                <ServiceRow connected={!!serviceConnected} onConnect={onConnectService} onDisconnect={onDisconnectService} />
              </SettingsSection>
            )}

            {onOpenHealth && (
              <SettingsSection>
                <SettingsRow
                  icon={<PulseIcon />}
                  title="Health"
                  action="Open"
                  subtitle="Use, setup and errors"
                  trailing={<Chevron />}
                  onClick={onOpenHealth}
                />
              </SettingsSection>
            )}

            <SettingsSection>
              <SettingsRow
                icon={<DownloadIcon />}
                title="Export library"
                action="Export"
                subtitle="Albums and tags as one JSON file"
                trailing={<Chevron />}
                onClick={() => setExportOpen(true)}
              />
            </SettingsSection>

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
                icon={<QuestionIcon />}
                title="How it works"
                action="Read"
                subtitle="Plays, Home, genres and more"
                trailing={<Chevron />}
                onClick={() => setHowOpen(true)}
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
    </SettingsLayout>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(SettingsPage)
