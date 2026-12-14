// A tiny app-wide notice bus. Anything (a hook, a handler, a rollback) can
// call notify() without threading callbacks through props; <Notices/> shows
// them as short-lived toasts.

export const NOTICE_EVENT = 'bummer-notice'

let nextId = 1

/**
 * notify('Couldn't save', { action: { label: 'Retry', onClick } })
 * Notices with the same `key` replace each other instead of stacking.
 */
export function notify(text, { action = null, key = null, durationMs = 5000 } = {}) {
  const notice = { id: nextId++, text, action, key: key ?? text, durationMs }
  window.dispatchEvent(new CustomEvent(NOTICE_EVENT, { detail: notice }))
  return notice.id
}
