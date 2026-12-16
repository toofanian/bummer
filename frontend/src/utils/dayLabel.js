// "2026-12-14" → "Today", "Yesterday", "Mon, Dec 14", or "Nov 25, 2025" for
// an earlier year (#314). Dates are calendar days in the user's time zone.
export function dayLabel(iso, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '')
  if (!m) return iso
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = Math.round((today - day) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  if (day.getFullYear() === now.getFullYear()) {
    return day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  }
  return day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
