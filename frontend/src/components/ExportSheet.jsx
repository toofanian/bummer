import { useEffect, useState } from 'react'
import { apiFetch } from '../api'
import BottomSheet from './library/BottomSheet'
import DesktopPanel from './DesktopPanel'

// Library export (#442): one self-describing JSON file. Opening the sheet starts building the file, so the
// Save/Download tap hands over a file that is already there. That matters on
// iPhone: the share sheet only opens straight from a tap, and a blob link
// clicked after a slow request does nothing in the Home Screen app. Phones
// that can share files get the share sheet (Save to Files, AirDrop, Mail);
// everything else gets a normal download.

const EXPORT_TIMEOUT_MS = 60_000
// Revoking the blob URL right after the click cancels the download in Safari.
const REVOKE_AFTER_MS = 60_000

function exportFileName(d = new Date()) {
  const pad = n => String(n).padStart(2, '0')
  return `bummer-library-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}

function canShareFile(file) {
  try {
    return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] })
  } catch {
    return false
  }
}

// The file to hand the share sheet, or null to download instead. A browser
// that won't share a JSON file may still take it labelled as plain text; the
// .json name keeps it a JSON file once saved.
function shareableFile(file) {
  if (canShareFile(file)) return file
  const asText = new File([file], file.name, { type: 'text/plain' })
  return canShareFile(asText) ? asText : null
}

function download(file) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
}

async function fetchExport(session) {
  const res = await apiFetch('/export', { timeoutMs: EXPORT_TIMEOUT_MS }, session)
  if (!res.ok) throw new Error('Export failed')
  const blob = await res.blob()
  return new File([blob], exportFileName(), { type: 'application/json' })
}

const count = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`

export default function ExportSheet({ session, albumCount, tagCount, desktop, onClose }) {
  const [file, setFile] = useState(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(true)

  // Each Try again bumps `tries`, which fetches afresh; a stale answer is dropped.
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let live = true
    fetchExport(session)
      .then(f => { if (live) setFile(f) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [session, tries])

  function retry() {
    setFailed(false)
    setTries(t => t + 1)
  }

  const share = !desktop && file ? shareableFile(file) : null

  const close = () => setOpen(false)

  function body() {
    async function save() {
      if (!file) return
      if (share) {
        try {
          await navigator.share({ files: [share] })
        } catch (err) {
          // Dismissing the share sheet is not a failure: leave the sheet up.
          if (err?.name === 'AbortError') return
          download(file)
        }
      } else {
        download(file)
      }
      close()
    }

    let action
    if (failed) {
      action = (
        <>
          <p className="m-0 text-sm text-red-400 [@media(prefers-color-scheme:light)]:text-red-700">Couldn&apos;t prepare your export.</p>
          <button type="button" onClick={retry} className="w-full h-11 text-[15px] font-semibold text-text bg-surface-2 border-none rounded-lg hover:bg-selected">
            Try again
          </button>
        </>
      )
    } else {
      action = (
        <button
          type="button"
          onClick={save}
          disabled={!file}
          aria-busy={!file}
          className="w-full h-11 text-[15px] font-semibold text-on-accent bg-accent border-none rounded-lg hover:brightness-110 disabled:opacity-60 disabled:cursor-wait"
        >
          {file ? (share ? 'Save' : 'Download') : 'Preparing…'}
        </button>
      )
    }

    return (
      <div className="flex flex-col gap-4 px-1 pt-1">
        <ul className="m-0 p-0 list-none flex flex-col gap-1.5">
          <Item>{count(albumCount, 'album')}, with dates, label and rotation</Item>
          <Item>{count(tagCount, 'tag')}, their folders and albums</Item>
        </ul>
        <p className="m-0 text-[14px] leading-snug text-text-dim">
          One JSON file that any app, or an AI, can read.
        </p>
        <div className="flex flex-col gap-2">{action}</div>
      </div>
    )
  }

  if (desktop) {
    return <DesktopPanel title="Export library" closeLabel="Cancel" open={open} onClose={onClose}>{body()}</DesktopPanel>
  }
  return (
    <BottomSheet title="Export library" open={open} onClose={onClose}>
      <div className="px-3 pt-3 pb-4">{body()}</div>
    </BottomSheet>
  )
}

function Item({ children }) {
  return (
    <li className="relative pl-4 text-[15px] leading-snug text-text">
      <span aria-hidden="true" className="absolute left-0 top-[0.55em] h-1.5 w-1.5 rounded-full bg-accent" />
      {children}
    </li>
  )
}
