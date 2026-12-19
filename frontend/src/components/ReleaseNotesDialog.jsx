import { useCallback, useEffect, useRef, useState } from 'react'
import { formatReleaseDate } from '../lib/releaseNotes'
import Spinner from './ui/Spinner'
import BottomSheet from './library/BottomSheet'

// Release notes from Settings (#382): the app's bottom sheet on phones
// (slides up, swipe down to close), a centered panel on desktop. `releases` is null while loading.
export default function ReleaseNotesDialog({ releases, failed, desktop, onClose }) {
  let body
  if (releases === null) {
    body = <div className="flex justify-center py-10"><Spinner size={18} label="Loading release notes" /></div>
  } else if (failed) {
    body = <p className="py-10 text-center text-sm text-text-dim">Couldn&apos;t load release notes.</p>
  } else if (releases.length === 0) {
    body = <p className="py-10 text-center text-sm text-text-dim">No releases yet.</p>
  } else {
    body = (
      <ol className="flex flex-col gap-3">
        {releases.map((r, i) => (
          <li key={r.version} className="rounded-xl bg-surface-2 px-4 pt-3.5 pb-4">
            <div className="flex items-baseline gap-2.5">
              <h3 className="m-0 font-display text-[26px] leading-none font-bold normal-case tracking-[0.01em] text-text">{r.version}</h3>
              {i === 0 && (
                <span className="self-center rounded-full bg-accent px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-on-accent">Latest</span>
              )}
              <span className="ml-auto text-[13px] text-text-dim whitespace-nowrap">{formatReleaseDate(r.date)}</span>
            </div>
            <ReleaseItems label="New" items={r.new} />
            <ReleaseItems label="Improved" items={r.improved} />
            <ReleaseItems label="Fixed" items={r.fixed} />
          </li>
        ))}
      </ol>
    )
  }

  if (!desktop) {
    return (
      <BottomSheet title="Release notes" onClose={onClose}>
        <div className="px-3 pt-3 pb-4">{body}</div>
      </BottomSheet>
    )
  }
  return <DesktopPanel onClose={onClose}>{body}</DesktopPanel>
}

const PANEL_MS = 200

// Desktop: a centered panel that fades and scales in, and back out on close.
function DesktopPanel({ onClose, children }) {
  const [shown, setShown] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const timer = useRef(null)
  const close = useCallback(() => {
    if (timer.current) return
    setLeaving(true)
    timer.current = setTimeout(onClose, PANEL_MS)
  }, [onClose])

  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true))
    const onKey = e => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKey)
    }
  }, [close])
  useEffect(() => () => clearTimeout(timer.current), [])

  const visible = shown && !leaving
  const ease = `${PANEL_MS}ms cubic-bezier(0.2, 0.6, 0.35, 1)`
  return (
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center bg-scrim p-5"
      style={{ opacity: visible ? 1 : 0, transition: `opacity ${ease}` }}
      onClick={e => { if (e.target === e.currentTarget) close() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notes-title"
        className="bg-surface border border-border rounded-2xl w-full max-w-lg max-h-[80vh] flex flex-col shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
        style={{ transform: visible ? 'none' : 'translateY(12px) scale(0.97)', transition: `transform ${ease}` }}
      >
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
          <h2 id="release-notes-title" className="m-0 font-display text-[22px] leading-none font-bold uppercase tracking-[0.02em] text-text">Release notes</h2>
          <button
            type="button"
            onClick={close}
            className="h-9 px-2 -mr-2 font-sans text-[15px] font-semibold text-accent bg-transparent border-none hover:opacity-80"
          >
            Done
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
          {children}
        </div>
      </div>
    </div>
  )
}

function ReleaseItems({ label, items }) {
  if (!items.length) return null
  return (
    <div className="mt-3.5">
      <p className="m-0 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-accent [@media(prefers-color-scheme:light)]:text-[#8a5300]">{label}</p>
      <ul className="m-0 mt-1.5 p-0 list-none flex flex-col gap-1.5">
        {items.map(item => (
          <li key={item} className="relative pl-4 text-[15px] leading-snug text-text">
            <span aria-hidden="true" className="absolute left-0 top-[0.55em] h-1.5 w-1.5 rounded-full bg-accent" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}
