import { useState } from 'react'
import { apiFetch } from '../api'
import BottomSheet from './library/BottomSheet'
import DesktopPanel from './DesktopPanel'

// Settings → Send feedback (#512): tell us something broke, or anything else,
// without a GitHub account. Saved with the screen, build and phone/desktop so
// the health dashboard can show it next to that person's recent errors.
const IDEAS_URL = 'https://github.com/toofanian/bummer/discussions'

export default function FeedbackSheet({ session, desktop, page = 'settings', onClose }) {
  const [open, setOpen] = useState(true)
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState('idle') // idle | sending | sent | failed

  async function send() {
    setStatus('sending')
    try {
      const res = await apiFetch('/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          page,
          app_build: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null,
          device: desktop ? 'desktop' : 'phone',
        }),
      }, session)
      if (!res.ok) throw new Error('send failed')
      setStatus('sent')
    } catch {
      setStatus('failed')
    }
  }

  function body() {
    if (status === 'sent') {
      return (
        <div className="flex flex-col gap-4 px-1 pt-1">
          <p className="m-0 text-[15px] text-text">Sent. Thanks.</p>
          <button type="button" onClick={() => setOpen(false)} className="w-full h-11 text-[15px] font-semibold text-text bg-surface-2 border-none rounded-lg hover:bg-selected">
            Done
          </button>
        </div>
      )
    }
    return (
      <div className="flex flex-col gap-3 px-1 pt-1">
        <textarea
          aria-label="Message"
          value={message}
          onChange={e => setMessage(e.target.value)}
          maxLength={4000}
          rows={5}
          placeholder="What happened?"
          className="w-full rounded-lg border border-border bg-surface-2 p-3 text-[16px] leading-snug text-text resize-none focus:outline-none focus:border-accent"
        />
        {status === 'failed' && (
          <p role="alert" className="m-0 text-sm text-red-400 [@media(prefers-color-scheme:light)]:text-red-700">Couldn&apos;t send. Try again.</p>
        )}
        <button
          type="button"
          onClick={send}
          disabled={!message.trim() || status === 'sending'}
          className="w-full h-11 text-[15px] font-semibold text-on-accent bg-accent border-none rounded-lg hover:brightness-110 disabled:opacity-60"
        >
          Send
        </button>
        <a href={IDEAS_URL} target="_blank" rel="noopener noreferrer" className="self-center text-[13px] text-text-dim underline underline-offset-2">
          Ideas on GitHub
        </a>
      </div>
    )
  }

  if (desktop) {
    return <DesktopPanel title="Send feedback" closeLabel="Cancel" open={open} onClose={onClose}>{body()}</DesktopPanel>
  }
  return (
    <BottomSheet title="Send feedback" open={open} onClose={onClose}>
      <div className="px-3 pt-3 pb-4">{body()}</div>
    </BottomSheet>
  )
}
