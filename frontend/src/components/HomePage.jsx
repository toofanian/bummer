import NoCover from './ui/NoCover'
import { CoverGridSkeleton } from './ui/Skeleton'
import { albumArtProps, decodeAhead } from '../lib/albumArt'
import { memo, useState, useEffect } from 'react'
import { apiFetch } from '../api'
import { jsonOrThrow } from '../errors'
import ErrorState from './ErrorState'
import { useIsMobile } from '../hooks/useIsMobile'
import TabBar from './TabBar'
import NowPlayingBadge from './NowPlayingBadge'
import { readHomeCache, writeHomeCache } from '../homeCache'
import { TabStack, TabPane } from './TabPanes'
import { useScrollPager } from '../hooks/useScrollPager'
import { useLongPress } from '../hooks/useLongPress'

// One cover. A tap opens the album; a long press (or right click) opens the
// album menu (#348).
const HomeTile = memo(function HomeTile({ album, isPlaying, playbackPaused, onPlay, onOpenAlbum, onAlbumMenu }) {
  const press = useLongPress(onAlbumMenu ? el => onAlbumMenu(album, el) : undefined)
  return (
    <div
      data-testid={`album-item-${album.service_id}`}
      data-tour="album-tile"
      {...press}
      onClick={() => { if (onOpenAlbum) onOpenAlbum(album.service_id, album); else onPlay(album.service_id) }}
      className="relative hover:z-10 cursor-pointer will-change-transform hover:scale-105 hover:brightness-110 active:scale-95 active:opacity-80 transition-all duration-200 ease-out select-none [-webkit-touch-callout:none]"
    >
      <div data-tile-cover className={`relative rounded-[3px]${isPlaying ? ' now-playing-art' : ''}`}>
        {album.image_url ? (
          <img ref={decodeAhead} {...albumArtProps(album.image_url, '(max-width: 768px) 33vw, 9vw', 300)} alt={album.name} className="bg-surface-2 w-full aspect-square rounded-[3px] object-cover block" />
        ) : (
          <NoCover name={album.name} showName className="w-full aspect-square rounded-[3px]" />
        )}
        {isPlaying && <NowPlayingBadge paused={playbackPaused} className="absolute bottom-1.5 right-1.5" />}
      </div>
    </div>
  )
})

// Home lists are short (60 at most), so every tile renders at once: revealing
// them in batches made a block of tiles pop in at the bottom mid-scroll (#338).
function AlbumList({ albums, onPlay, onOpenAlbum, onAlbumMenu, playingId, playbackPaused }) {
  if (!albums || albums.length === 0) {
    return <div className="px-4 py-6 text-text-dim text-sm italic">Nothing yet</div>
  }

  return (
    <div className="grid grid-cols-3 gap-1 p-2">
      {albums.map(album => (
        <HomeTile
          key={album.service_id}
          album={album}
          isPlaying={playingId != null && album.service_id === playingId}
          playbackPaused={playbackPaused}
          onPlay={onPlay}
          onOpenAlbum={onOpenAlbum}
          onAlbumMenu={onAlbumMenu}
        />
      ))}
    </div>
  )
}

const TABS = [
  { id: 'added', label: 'Recently Added', shortLabel: 'Added' },
  { id: 'played', label: 'Recently Played', shortLabel: 'Played' },
  { id: 'recommended', label: 'Related', shortLabel: 'Related' },
  { id: 'rediscover', label: 'Lost', shortLabel: 'Lost' },
]
const TAB_IDS = TABS.map(t => t.id)

function HomePage({ onPlay, onAlbumMenu, session, onOpenAlbum, playingId = null, playbackPaused = false, active = true }) {
  const isMobile = useIsMobile()
  const userId = session?.user?.id ?? null
  // Last Home data, shown at once while it refreshes in the background (#232).
  const [data, setData] = useState(() => readHomeCache(userId))
  const [loading, setLoading] = useState(() => data === null)
  const [activeTab, setActiveTab] = useState('added')
  // Phone: swipe the list left/right for the next/previous tab (#326).
  const swipeRef = useScrollPager({ tabs: TAB_IDS, activeTab, onChange: setActiveTab, enabled: isMobile })
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  // Fetched when Home is built (even hidden, ahead of time), and again
  // (quietly, over what is shown) each time its tab is opened: the screen
  // itself stays mounted (#295).
  const hasData = data !== null
  useEffect(() => {
    if (!active && hasData) return
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the last error before refetching
    setError(null)
    apiFetch('/home', { background: hasData }, session)
      .then(jsonOrThrow)
      .then(d => {
        if (cancelled) return
        setData(writeHomeCache(userId, d))
        setLoading(false)
      })
      .catch(err => { if (!cancelled) { setError(err); setLoading(false) } })
    return () => { cancelled = true }
  }, [attempt, active])  // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return isMobile
      ? <CoverGridSkeleton testId="home-loading" count={18} />
      : (
        <div data-testid="home-loading" className="flex h-full">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex-1 flex flex-col">
              <div className="flex-shrink-0" style={{ height: 44 }} />
              <CoverGridSkeleton count={15} />
            </div>
          ))}
        </div>
      )
  }
  // A failed load is not an empty history: don't tell the user to start playing.
  if (error && !data) return <ErrorState error={error} onRetry={() => setAttempt(a => a + 1)} fullScreen={false} />

  const sections = data ? {
    played: data.recently_played ?? [],
    added: data.recently_added ?? [],
    recommended: data.recommended ?? [],
    rediscover: data.rediscover ?? [],
  } : { played: [], added: [], recommended: [], rediscover: [] }

  const isEmpty = Object.values(sections).every(s => s.length === 0)

  if (!data || isEmpty) {
    return (
      <div className="flex items-center justify-center min-h-[40vh] text-text-dim text-base">
        <p>Start playing albums to see your listening history here.</p>
      </div>
    )
  }

  if (isMobile) {
    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div data-tour="home-rows" className="flex-shrink-0">
          <TabBar
            tabs={TABS.map(t => ({ id: t.id, label: t.shortLabel }))}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />
        </div>
        {/* Each list stays built once opened; switching only hides it (#295). */}
        <TabStack ref={swipeRef} paged className="flex-1">
          {TABS.map(tab => (
            <TabPane key={tab.id} tabId={tab.id} paged active={activeTab === tab.id} className="overflow-y-auto overflow-x-hidden overscroll-y-contain prompt-row-scroll">
              <AlbumList albums={sections[tab.id]} onPlay={onPlay} playingId={playingId} playbackPaused={playbackPaused} onOpenAlbum={onOpenAlbum} onAlbumMenu={onAlbumMenu} />
            </TabPane>
          ))}
        </TabStack>
      </div>
    )
  }

  return (
    <div className="flex h-full">
      {TABS.map((tab) => (
        <div key={tab.id} className="flex-1 flex flex-col">
          <div data-tour="home-rows" className="px-4 py-2 font-display text-[19px] leading-none tracking-[0.04em] uppercase text-text text-center flex-shrink-0 flex items-center justify-center" style={{ height: 44 }}>{tab.label}</div>
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain prompt-row-scroll">
            <AlbumList albums={sections[tab.id]} onPlay={onPlay} playingId={playingId} playbackPaused={playbackPaused} onOpenAlbum={onOpenAlbum} onAlbumMenu={onAlbumMenu} />
          </div>
        </div>
      ))}
    </div>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(HomePage)
