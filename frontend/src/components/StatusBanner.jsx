// One slim strip under the header for conditions that affect the whole app.
// Only the most important one shows: offline > rate limited > Spotify down.
export default function StatusBanner({ offline = false, rateLimited = false, spotifyDown = false }) {
  let text = null
  if (offline) text = "You're offline · Showing your saved library"
  else if (rateLimited) text = 'Spotify is rate-limiting us · Try again in a few minutes'
  else if (spotifyDown) text = "Spotify isn't responding · Your library is safe"
  if (!text) return null
  return (
    <div
      role="status"
      className="px-4 py-1.5 bg-surface-2 border-b border-border font-mono text-[11px] font-bold tracking-wider uppercase text-text-dim text-center"
    >
      {text}
    </div>
  )
}
