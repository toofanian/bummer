import { useCallback, useEffect, useRef, useState } from 'react'
import { FULL_RELEASES, formatReleaseDate } from '../lib/releaseNotes'
import Spinner from './ui/Spinner'
import BottomSheet from './library/BottomSheet'
import { ChevronIcon } from './icons'

// Release notes from Settings (#382): the app's bottom sheet on phones
// (slides up, swipe down to close), a centered panel on desktop. `releases`
// is null while loading. The roadmap (open milestones) comes first, then the
// latest FULL_RELEASES releases in full, then older ones as rows that open.
export default function ReleaseNotesDialog({ releases, roadmap = [], failed, desktop, onClose }) {
  let body
  if (releases === null) {
    body = <div className="flex justify-center py-10"><Spinner size={18} label="Loading release notes" /></div>
  } else if (failed) {
    body = <p className="py-10 text-center text-sm text-text-dim">Couldn&apos;t load release notes.</p>
  } else {
    const full = releases.slice(0, FULL_RELEASES)
    const older = releases.slice(FULL_RELEASES)
    body = (
      <div className="flex flex-col gap-5">
        {roadmap.length > 0 && (
          <section className="flex flex-col gap-2">
            <SectionLabel>Up next</SectionLabel>
            {roadmap.map(m => (
              <div key={m.title} className="rounded-xl border border-dashed border-border px-4 pt-3 pb-3.5">
                <div className="flex items-center gap-2">
                  {m.label && (
                    <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-text-dim">{m.label}</span>
                  )}
                  <h3 className="m-0 font-display text-[20px] leading-tight font-bold normal-case tracking-[0.01em] text-text">{m.title}</h3>
                </div>
                {m.items.length > 0 && (
                  <ul className="m-0 mt-2 p-0 list-none flex flex-col gap-1">
                    {m.items.map(item => (
                      <li key={item} className="relative pl-4 text-[14px] leading-snug text-text-dim">
                        <span aria-hidden="true" className="absolute left-0.5 top-[0.5em] h-1.5 w-1.5 rounded-full border border-text-dim" />
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
        )}
        {releases.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-dim">No releases yet.</p>
        ) : (
          <section className="flex flex-col gap-2">
            {roadmap.length > 0 && <SectionLabel>Released</SectionLabel>}
            <ol className="m-0 p-0 list-none flex flex-col gap-3">
              {full.map((r, i) => (
                <li key={r.version} className="rounded-xl bg-surface-2 px-4 pt-3.5 pb-4">
                  <div className="flex items-baseline gap-2.5">
                    <h3 className="m-0 font-display text-[26px] leading-none font-bold normal-case tracking-[0.01em] text-text">{r.version}</h3>
                    {i === 0 && (
                      <span className="self-center rounded-full bg-accent px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-on-accent">Latest</span>
                    )}
                    <span className="ml-auto text-[13px] text-text-dim whitespace-nowrap">{formatReleaseDate(r.date)}</span>
                  </div>
                  <ReleaseGroups release={r} />
                </li>
              ))}
            </ol>
            {older.length > 0 && (
              <ol className="m-0 mt-1 p-0 list-none rounded-xl bg-surface-2 divide-y divide-border overflow-hidden">
                {older.map(r => <OlderRelease key={r.version} release={r} />)}
              </ol>
            )}
          </section>
        )}
      </div>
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

function SectionLabel({ children }) {
  return <h3 className="m-0 px-1 font-sans text-[13px] font-semibold normal-case tracking-normal text-text-dim">{children}</h3>
}

function ReleaseGroups({ release }) {
  return (
    <>
      <ReleaseItems label="New" items={release.new} />
      <ReleaseItems label="Improved" items={release.improved} />
      <ReleaseItems label="Fixed" items={release.fixed} />
    </>
  )
}

// An older release: one row (version and date) that opens to its notes.
function OlderRelease({ release }) {
  const [open, setOpen] = useState(false)
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 min-h-12 px-4 py-2.5 text-left bg-transparent border-none rounded-none text-text hover:bg-hover active:bg-selected"
      >
        <span className="font-display text-[18px] leading-none font-bold normal-case tracking-[0.01em]">{release.version}</span>
        <span className="ml-auto text-[13px] text-text-dim whitespace-nowrap">{formatReleaseDate(release.date)}</span>
        <span className="flex text-text-dim transition-transform duration-200" style={{ transform: open ? 'rotate(90deg)' : 'none' }}>
          <ChevronIcon size={12} />
        </span>
      </button>
      {open && <div className="px-4 pb-4 -mt-2"><ReleaseGroups release={release} /></div>}
    </li>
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
