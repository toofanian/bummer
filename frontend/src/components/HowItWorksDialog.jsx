import { useState } from 'react'
import { HOW_IT_WORKS } from '../lib/howItWorks'
import BottomSheet from './library/BottomSheet'
import DesktopPanel from './DesktopPanel'
import { ChevronIcon, ExternalIcon } from './icons'

const TITLE = 'How it works'

// Settings → How it works (#446): the rules Bummer follows behind the scenes,
// as questions that open to short answers. The words live in
// lib/howItWorks.js. Phone: the app's bottom sheet; desktop: a centered panel.
export default function HowItWorksDialog({ desktop, onClose }) {
  const body = (
    <ul className="m-0 p-0 list-none rounded-xl bg-surface-2 divide-y divide-border overflow-hidden">
      {HOW_IT_WORKS.map(entry => <Topic key={entry.id} entry={entry} />)}
    </ul>
  )
  if (!desktop) {
    return (
      <BottomSheet title={TITLE} onClose={onClose}>
        <div className="px-3 pt-3 pb-4">{body}</div>
      </BottomSheet>
    )
  }
  return <DesktopPanel title={TITLE} onClose={onClose}>{body}</DesktopPanel>
}

function Topic({ entry }) {
  const [open, setOpen] = useState(false)
  const answerId = `how-${entry.id}`
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={answerId}
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 min-h-12 px-4 py-3 text-left bg-transparent border-none rounded-none text-text hover:bg-hover active:bg-selected"
      >
        <span className="flex-1 text-[15px] leading-snug font-semibold">{entry.question}</span>
        <span className="flex flex-shrink-0 text-text-dim transition-transform duration-200" style={{ transform: open ? 'rotate(90deg)' : 'none' }}>
          <ChevronIcon size={12} />
        </span>
      </button>
      {open && (
        <div id={answerId} className="flex flex-col gap-2.5 px-4 pb-4 -mt-0.5">
          {entry.answer.map((part, i) => (typeof part === 'string'
            ? <p key={i} className="m-0 text-[15px] leading-relaxed text-text-dim">{part}</p>
            : (
              <ul key={i} className="m-0 p-0 list-none flex flex-col gap-1.5">
                {part.bullets.map(item => (
                  <li key={item} className="relative pl-4 text-[15px] leading-snug text-text-dim">
                    <span aria-hidden="true" className="absolute left-0 top-[0.55em] h-1.5 w-1.5 rounded-full bg-accent" />
                    {item}
                  </li>
                ))}
              </ul>
            )))}
          {entry.link && (
            <a
              href={entry.link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="self-start inline-flex items-center gap-1.5 text-[15px] font-semibold text-accent no-underline hover:underline"
            >
              {entry.link.label} <ExternalIcon size={12} />
            </a>
          )}
        </div>
      )}
    </li>
  )
}
