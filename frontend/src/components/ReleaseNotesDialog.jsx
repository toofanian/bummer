import { useEffect } from 'react'
import { formatReleaseDate } from '../lib/releaseNotes'
import Spinner from './ui/Spinner'

// Release notes from Settings (#382): a full-height sheet on phones, a
// centered panel on desktop. `releases` is null while loading.
export default function ReleaseNotesDialog({ releases, failed, desktop, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  let body
  if (releases === null) {
    body = <div className="flex justify-center py-10"><Spinner size={18} label="Loading release notes" /></div>
  } else if (failed) {
    body = <p className="py-10 text-center text-sm text-text-dim">Couldn&apos;t load release notes.</p>
  } else if (releases.length === 0) {
    body = <p className="py-10 text-center text-sm text-text-dim">No releases yet.</p>
  } else {
    body = (
      <ol className="flex flex-col divide-y divide-border">
        {releases.map(r => (
          <li key={r.version} className="py-4 first:pt-1">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="m-0 font-display text-[19px] uppercase tracking-[0.03em] text-text">{r.version}</h3>
              <span className="text-[12px] text-text-dim">{formatReleaseDate(r.date)}</span>
            </div>
            <ReleaseItems label="New" items={r.new} />
            <ReleaseItems label="Fixed" items={r.fixed} />
          </li>
        ))}
      </ol>
    )
  }

  return (
    <div
      className={`fixed inset-0 z-[700] flex bg-scrim ${desktop ? 'items-center justify-center p-5' : 'items-end'}`}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notes-title"
        className={desktop
          ? 'bg-surface border border-border rounded-2xl w-full max-w-lg max-h-[80vh] flex flex-col shadow-[0_12px_40px_rgba(0,0,0,0.45)]'
          : 'bg-surface w-full h-[calc(100%-env(safe-area-inset-top)-12px)] rounded-t-2xl flex flex-col'}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
          <h2 id="release-notes-title" className="m-0 font-sans text-[17px] font-semibold normal-case tracking-normal text-text">Release notes</h2>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 text-[15px] font-semibold text-text bg-surface-2 border-none rounded-lg hover:bg-selected"
          >
            Done
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(20px+env(safe-area-inset-bottom))]">
          {body}
        </div>
      </div>
    </div>
  )
}

function ReleaseItems({ label, items }) {
  if (!items.length) return null
  return (
    <div className="mt-2">
      <p className="m-0 text-[12px] font-semibold text-text-dim">{label}</p>
      <ul className="m-0 mt-1 pl-4 list-disc flex flex-col gap-1 text-[14px] leading-snug text-text marker:text-text-dim">
        {items.map(item => <li key={item}>{item}</li>)}
      </ul>
    </div>
  )
}
