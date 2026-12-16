import { useEffect, useRef, useState } from 'react'
import { NOTICE_EVENT } from '../notices'

const MAX_NOTICES = 3

/**
 * Short-lived toasts for things that failed quietly in the background
 * (a save that was rolled back, a sync that couldn't finish). Fed by
 * notify() in notices.js.
 *
 * bottom — CSS length for the stack's bottom edge, so it clears the
 *          playback bar / tab bar of the current layout.
 */
export default function Notices({ bottom = '88px' }) {
  const [notices, setNotices] = useState([])
  const timers = useRef(new Map())

  function dismiss(id) {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setNotices(ns => ns.filter(n => n.id !== id))
  }

  useEffect(() => {
    const onNotice = (e) => {
      const notice = e.detail
      setNotices(ns => [...ns.filter(n => n.key !== notice.key), notice].slice(-MAX_NOTICES))
      timers.current.set(notice.id, setTimeout(() => dismiss(notice.id), notice.durationMs))
    }
    window.addEventListener(NOTICE_EVENT, onNotice)
    const pending = timers.current
    return () => {
      window.removeEventListener(NOTICE_EVENT, onNotice)
      pending.forEach(t => clearTimeout(t))
    }
  }, [])

  if (notices.length === 0) return null

  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 z-[400] flex flex-col gap-2 w-[min(92vw,420px)] pointer-events-none"
      style={{ bottom }}
    >
      {notices.map(n => (
        <div
          key={n.id}
          role="status"
          className="pointer-events-auto flex items-center gap-3 pl-4 pr-2 py-2.5 min-h-12 bg-surface-2 border border-border rounded-xl shadow-[0_8px_28px_rgba(0,0,0,0.35)] text-sm text-text"
        >
          <span className="flex-1 min-w-0">{n.text}</span>
          {n.action && (
            <button
              type="button"
              onClick={() => { n.action.onClick(); dismiss(n.id) }}
              className="shrink-0 bg-transparent border-none px-1 py-1 text-sm font-semibold text-accent cursor-pointer hover:bg-transparent hover:opacity-80"
            >
              {n.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => dismiss(n.id)}
            className="tap-target shrink-0 w-7 h-7 flex items-center justify-center bg-transparent border-none p-0 text-text-dim cursor-pointer hover:text-text hover:bg-transparent leading-none text-lg"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
