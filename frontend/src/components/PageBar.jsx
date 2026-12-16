import { ChevronLeftIcon } from 'lucide-react'

/**
 * The bar across the top of the album, artist and label pages (#263): Back on
 * the left, the page's name ("Album info") in the middle, an optional control
 * on the right. It sits above the page's scroll pane, never inside it, so a
 * scroll bounce can't drag it down (#291); the phone status-bar strip above it
 * takes its colour (.app:has(.page-bar) in tailwind.css).
 */
export default function PageBar({ title, backLabel = 'Back', onBack, right = null }) {
  return (
    <div
      data-testid="page-bar"
      className="page-bar relative z-[5] flex-shrink-0 grid grid-cols-[1fr_auto_1fr] items-center h-11 px-2 md:px-4 bg-bar border-b border-border"
    >
      <div className="flex">
        <button
          type="button"
          aria-label="Back"
          onClick={onBack}
          className="flex items-center gap-0.5 px-1.5 min-h-9 bg-transparent border-none rounded-none text-sm text-text-dim hover:text-text hover:bg-transparent cursor-pointer"
        >
          <ChevronLeftIcon size={18} aria-hidden="true" />
          <span className="truncate max-w-[30vw]">{backLabel}</span>
        </button>
      </div>
      <div className="font-mono text-[12px] font-semibold tracking-[0.14em] uppercase text-text">{title}</div>
      <div className="flex justify-end">{right}</div>
    </div>
  )
}
