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
            className="h-11 px-6 bg-accent text-on-accent border-none rounded-lg text-[15px] font-semibold cursor-pointer transition-opacity duration-150 hover:bg-accent hover:opacity-90 disabled:opacity-50 disabled:cursor-default"
          >
            {retrying ? 'Trying…' : 'Try again'}
          </button>
        )}
        {secondaryAction && (
          <button
            type="button"
            onClick={secondaryAction.onClick}
            className="h-11 px-4 bg-transparent text-text-dim border-none rounded-lg text-[15px] font-semibold cursor-pointer hover:bg-transparent hover:text-text"
          >
            {secondaryAction.label}
          </button>
        )}
      </div>
    </div>
  )
}
