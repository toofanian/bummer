import { describeError } from '../errors'

/**
 * Full-screen (or full-pane) failure state with friendly copy and a retry.
 *
 * error           — the thrown error (ApiError, TypeError, …), or
 * kind            — an errorKind() string, when there is no error object
 * onRetry         — shows a "Try again" button
 * retrying        — disables the button while a retry runs
 * secondaryAction — { label, onClick } for a quieter second button
 */
export default function ErrorState({ error, kind, onRetry, retrying = false, secondaryAction, fullScreen = true }) {
  const { title, message } = describeError(kind ?? error)
  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center text-center gap-3 px-6 ${fullScreen ? 'min-h-dvh' : 'py-16'}`}
    >
      <h2 className="font-display font-normal text-[22px] tracking-[0.03em] uppercase text-text">{title}</h2>
      <p className="max-w-xs text-sm text-text-dim">{message}</p>
      <div className="flex items-center gap-3 mt-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="px-5 py-2 bg-surface-2 text-text border border-border rounded-[3px] font-mono text-xs font-bold tracking-wider uppercase cursor-pointer transition-colors duration-150 hover:bg-hover disabled:text-text-dim disabled:cursor-default"
          >
            {retrying ? 'Trying…' : 'Try again'}
          </button>
        )}
        {secondaryAction && (
          <button
            type="button"
            onClick={secondaryAction.onClick}
            className="px-3 py-2 bg-transparent text-text-dim border-none font-mono text-xs font-bold tracking-wider uppercase cursor-pointer hover:text-text"
          >
            {secondaryAction.label}
          </button>
        )}
      </div>
    </div>
  )
}
