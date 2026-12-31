// Listening History rows (#424): plays and untracked gaps in one list, newest
// first, grouped by calendar day in the user's time zone. A gap sits where it
// ended, between the plays either side of it.

const pad = n => String(n).padStart(2, '0')

export function localDay(iso) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function buildTimeline(days, gaps) {
  // Both lists arrive newest first; merge them, keeping the plays' order.
  const pending = (gaps || [])
    .map(gap => ({ gap: true, start: gap.start, end: gap.end, _at: gap.end }))
    .sort((a, b) => new Date(b._at) - new Date(a._at))
  const items = []
  for (const day of days || []) {
    for (const play of day.plays) {
      while (pending.length && new Date(pending[0]._at) >= new Date(play.played_at)) items.push(pending.shift())
      items.push({ ...play, _at: play.played_at })
    }
  }
  items.push(...pending)
  let prevDate = null
  return items.map((item, i) => {
    const date = localDay(item._at)
    const out = {
      ...item,
      _date: date,
      _showDate: date !== prevDate,
      _key: item.gap ? `gap-${item.end}` : `${date}-${item.album.service_id}-${item._at}-${i}`,
    }
    prevDate = date
    return out
  })
}
