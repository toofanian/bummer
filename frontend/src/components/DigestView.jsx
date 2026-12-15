import { albumArtProps } from '../lib/albumArt'
import { useEffect, useState, useMemo } from 'react'
import { apiFetch } from '../api'
import { errorFromResponse } from '../errors'
import ErrorState from './ErrorState'
import { useIsMobile } from '../hooks/useIsMobile'
import VirtualList from './virtual/VirtualList'
import TabBar from './TabBar'
// A Digest album row: tap opens the album page.
function DigestAlbumRow({ album, onPlay, onOpenAlbum, style, children }) {
  return (
    <div onClick={() => { if (onOpenAlbum) onOpenAlbum(album.service_id, album); else onPlay(album.service_id) }}
      className="flex items-center gap-2.5 px-4 py-1.5 cursor-pointer transition-colors duration-150 hover:bg-hover active:bg-selected"
      style={style}>
      {children}
    </div>
  )
}

function ChangesSection({ onPlay, session, onOpenAlbum }) {
  const [days, setDays] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiFetch('/digest/changelog', {}, session)
      .then(res => {
        if (cancelled) return null
        if (!res.ok) return errorFromResponse(res).then(e => { throw e })
        return res.json()
      })
      .then(json => {
        if (cancelled || !json) return
        setDays(json.days)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        setError(err)
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [attempt])  // eslint-disable-line react-hooks/exhaustive-deps

  function formatTime(isoString) {
    const d = new Date(isoString)
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  }

  const allEvents = useMemo(() => {
    const flat = []
    for (const day of days) {
      day.events.forEach((event, i) => {
        flat.push({ ...event, _date: day.date, _showDate: i === 0, _key: `${day.date}-${event.album.service_id}-${i}` })
      })
    }
    return flat
  }, [days])

  if (loading) return <div className="px-4 py-6 text-text-dim text-sm">Loading changes...</div>
  if (error) return <ErrorState error={error} onRetry={() => setAttempt(a => a + 1)} fullScreen={false} />
  if (days.length === 0) return <div className="px-4 py-6 text-text-dim text-sm italic">No changes recorded yet.</div>

  const badgeMap = {
    added: { symbol: '+', color: 'text-green-400' },
    removed: { symbol: '\u2212', color: 'text-red-400' },
    // ± for removed and added back: a plain glyph (↕ shows as an emoji on iOS).
    bounced: { symbol: '\u00b1', color: 'text-accent' },
  }

  // Only the events near the viewport are rendered (#248).
  return (
    <VirtualList
      items={allEvents}
      getKey={event => event._key}
      estimateSize={i => (allEvents[i]._showDate ? 72 : 48)}
      restoreKey="digest-changes"
      renderItem={event => {
        const badge = badgeMap[event.type] || badgeMap.added
        const dimStyle = event.type === 'removed' ? { opacity: 0.5 } : {}
        return (
          <div>
            {event._showDate && (
              <div className="mx-4 mt-2 pt-1 pb-1 border-b border-accent font-mono text-[12px] font-semibold tracking-[0.1em] text-text">{event._date}</div>
            )}
            <DigestAlbumRow album={event.album} onPlay={onPlay} onOpenAlbum={onOpenAlbum} style={dimStyle}>
              <span aria-hidden="true" className={`${badge.color} w-3 text-center text-xs font-bold flex-shrink-0`}>{badge.symbol}</span>
              {event.album.image_url && <img {...albumArtProps(event.album.image_url, 36)} loading="lazy" decoding="async" alt="" className="w-9 h-9 rounded-[3px] flex-shrink-0 object-cover" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-text truncate">{event.album.name ?? 'Unknown album'}</div>
                <div className="text-xs text-text-dim truncate">{event.album.artists?.join(', ') ?? 'Unknown artist'}</div>
              </div>
              <span className="text-xs text-text-dim flex-shrink-0">{formatTime(event.changed_at)}</span>
            </DigestAlbumRow>
          </div>
        )
      }}
    />
  )
}

function HistorySection({ onPlay, session, onOpenAlbum }) {
  const [days, setDays] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiFetch('/digest/history', {}, session)
      .then(res => {
        if (cancelled) return null
        if (!res.ok) return errorFromResponse(res).then(e => { throw e })
        return res.json()
      })
      .then(json => {
        if (cancelled || !json) return
        setDays(json.days)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        setError(err)
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [attempt])  // eslint-disable-line react-hooks/exhaustive-deps

  function formatTime(isoString) {
    const d = new Date(isoString)
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  }

  const allPlays = useMemo(() => {
    const flat = []
    for (const day of days) {
      day.plays.forEach((play, i) => {
        flat.push({ ...play, _date: day.date, _showDate: i === 0, _key: `${day.date}-${play.album.service_id}-${i}` })
      })
    }
    return flat
  }, [days])

  if (loading) return <div className="px-4 py-6 text-text-dim text-sm">Loading history...</div>
  if (error) return <ErrorState error={error} onRetry={() => setAttempt(a => a + 1)} fullScreen={false} />
  if (days.length === 0) return <div className="px-4 py-6 text-text-dim text-sm italic">No listening history yet.</div>

  // Only the plays near the viewport are rendered (#248).
  return (
    <VirtualList
      items={allPlays}
      getKey={play => play._key}
      estimateSize={i => (allPlays[i]._showDate ? 72 : 48)}
      restoreKey="digest-history"
      renderItem={play => {
        return (
          <div>
            {play._showDate && (
              <div className="mx-4 mt-2 pt-1 pb-1 border-b border-accent font-mono text-[12px] font-semibold tracking-[0.1em] text-text">{play._date}</div>
            )}
            <DigestAlbumRow album={play.album} onPlay={onPlay} onOpenAlbum={onOpenAlbum}>
              {play.album.image_url && <img {...albumArtProps(play.album.image_url, 36)} loading="lazy" decoding="async" alt="" className="w-9 h-9 rounded-[3px] flex-shrink-0 object-cover" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-text truncate">{play.album.name ?? 'Unknown album'}</div>
                <div className="text-xs text-text-dim truncate">{play.album.artists?.join(', ') ?? 'Unknown artist'}</div>
              </div>
              <span className="text-xs text-text-dim flex-shrink-0">{formatTime(play.played_at)}</span>
            </DigestAlbumRow>
          </div>
        )
      }}
    />
  )
}

function StatsSection({ onPlay, session, onOpenAlbum }) {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiFetch('/digest/stats', {}, session)
      .then(res => {
        if (cancelled) return null
        if (!res.ok) return errorFromResponse(res).then(e => { throw e })
        return res.json()
      })
      .then(json => {
        if (cancelled || !json) return
        setStats(json)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        setError(err)
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [attempt])  // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="px-4 py-6 text-text-dim text-sm">Loading stats...</div>
  if (error) return <ErrorState error={error} onRetry={() => setAttempt(a => a + 1)} fullScreen={false} />
  if (!stats) return null

  return (
    <div>
      <div className="px-4 pt-2 pb-1 font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-text-dim">Top Albums</div>
      {stats.top_albums.map((item, i) => (
        <DigestAlbumRow key={item.album.service_id} album={item.album} onPlay={onPlay} onOpenAlbum={onOpenAlbum}>
          <span className="text-xs font-semibold text-text-dim w-5 text-right flex-shrink-0">{i + 1}</span>
          {item.album.image_url && <img {...albumArtProps(item.album.image_url, 36)} loading="lazy" decoding="async" alt="" className="w-9 h-9 rounded-[3px] flex-shrink-0 object-cover" />}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-text truncate">{item.album.name ?? 'Unknown album'}</div>
            <div className="text-xs text-text-dim truncate">{item.album.artists?.join(', ') ?? 'Unknown artist'}</div>
          </div>
          <span className="text-xs font-semibold text-text-dim bg-border rounded-full py-0.5 px-[7px] flex-shrink-0">{item.play_count}</span>
        </DigestAlbumRow>
      ))}

      <div className="px-4 pt-4 pb-1 font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-text-dim">Top Artists</div>
      {stats.top_artists.map((item, i) => (
        <div key={item.artist} className="flex items-center gap-2.5 px-4 py-1.5">
          <span className="text-xs font-semibold text-text-dim w-5 text-right flex-shrink-0">{i + 1}</span>
          {item.image_url ? (
            <img
              {...albumArtProps(item.image_url, 32)}
              loading="lazy"
              decoding="async"
              alt={item.artist}
              className="w-8 h-8 rounded-full object-cover flex-shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-surface-2 flex items-center justify-center text-text-dim text-sm font-semibold flex-shrink-0">
              {item.artist.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-text truncate">{item.artist}</div>
          </div>
          <span className="text-xs font-semibold text-text-dim bg-border rounded-full py-0.5 px-[7px] flex-shrink-0">{item.play_count}</span>
        </div>
      ))}
    </div>
  )
}

export default function DigestView({ onPlay, session, onOpenAlbum }) {
  const isMobile = useIsMobile()
  const [activeTab, setActiveTab] = useState('changes')

  if (!isMobile) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex flex-shrink-0">
          <div className="flex-1 px-4 font-display text-[19px] uppercase tracking-[0.03em] text-text flex items-center" style={{ height: 44 }}>Library Changes</div>
          <div className="flex-1 px-4 font-display text-[19px] uppercase tracking-[0.03em] text-text flex items-center" style={{ height: 44 }}>Listening History</div>
          <div className="flex-1 px-4 font-display text-[19px] uppercase tracking-[0.03em] text-text flex items-center" style={{ height: 44 }}>Monthly Stats</div>
        </div>
        <div className="flex flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 prompt-row-scroll">
            <ChangesSection onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} />
          </div>
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 prompt-row-scroll">
            <HistorySection onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} />
          </div>
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pb-20 prompt-row-scroll">
            <StatsSection onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      <TabBar
        tabs={[
          { id: 'changes', label: 'Changes' },
          { id: 'history', label: 'History' },
          { id: 'stats', label: 'Stats' },
        ]}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        {activeTab === 'changes' && (
          <>
            <div className="px-4 pt-3 pb-2 font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-text-dim">Library Changes</div>
            <ChangesSection onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} />
          </>
        )}
        {activeTab === 'history' && (
          <>
            <div className="px-4 pt-3 pb-2 font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-text-dim">Listening History</div>
            <HistorySection onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} />
          </>
        )}
        {activeTab === 'stats' && (
          <>
            <div className="px-4 pt-3 pb-2 font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-text-dim">Monthly Stats</div>
            <StatsSection onPlay={onPlay} session={session} onOpenAlbum={onOpenAlbum} />
          </>
        )}
      </div>
    </div>
  )
}
