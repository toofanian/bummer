// A small ring spinner in the accent colour (#314): the one loading mark used
// across the app instead of "Loading..." text.
export default function Spinner({ size = 20, className = '', label = 'Loading' }) {
  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-block flex-shrink-0 rounded-full border-2 border-border border-t-accent animate-spin ${className}`}
      style={{ width: size, height: size }}
    />
  )
}
