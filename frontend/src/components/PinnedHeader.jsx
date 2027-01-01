import { useState } from 'react'

// Phone (#406, #565): once a page's big header scrolls off the top, a slim
// strip with a small picture, the name, a line under it and an optional
// button shows under the bar and stays there. Album, artist and label
// pages all use it. It sits outside the scroll pane, like the bar (#291), so
// put it in a `relative` wrapper beside the pane. It appears and goes at
// once, with no fade (#549): a half-see-through strip showed the page's tabs
// through it next to the locked copy. Its contents mount the first time it
// shows, then stay.
export default function PinnedHeader({ shown, thumb, title, italic = false, subtitle, action = null, testId }) {
  const [mounted, setMounted] = useState(false)
  if (shown && !mounted) setMounted(true)
  return (
    <div
      data-testid={testId}
      aria-hidden={shown ? undefined : 'true'}
      inert={!shown}
      className={`md:hidden absolute top-0 inset-x-0 z-[4] flex items-center gap-3 h-14 px-4 bg-bar border-b border-border ${shown ? '' : 'invisible pointer-events-none'}`}
    >
      {mounted && (<>
        {thumb}
        <div className="flex-1 min-w-0">
          <div className={`font-display text-[15px] uppercase tracking-[0.02em] leading-tight text-text truncate ${italic ? 'italic' : ''}`}>{title}</div>
          {subtitle != null && <div className="text-xs text-text-dim truncate">{subtitle}</div>}
        </div>
        {action}
      </>)}
    </div>
  )
}
