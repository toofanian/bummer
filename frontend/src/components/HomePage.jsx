import { albumArtProps } from '../lib/albumArt'
import { useState, useEffect } from 'react'
import { apiFetch } from '../api'
import { useIsMobile } from '../hooks/useIsMobile'
import TabBar from './TabBar'
import NowPlayingBadge from './NowPlayingBadge'
import VirtualGrid from './virtual/VirtualGrid'
import { readHomeCache, writeHomeCache } from '../homeCache'

function AlbumList({ albums, onPlay, playingId, playbackPaused, restoreKey }) {
  if (!albums || albums.length === 0) {
    return <div className="px-4 py-6 text-text-dim text-sm italic">Nothing yet</div>
  }

  // Only the rows of covers near the viewport are rendered (#248).
  return (
    <div className="p-2">
      <VirtualGrid
        items={albums}
        getKey={album => album.service_id}
        columns={3}
        captionHeight={4}
        rowClassName="grid grid-cols-3 gap-1 pb-1"
        restoreKey={restoreKey}
        renderItem={album => {
          const isPlaying = playingId != null && album.service_id === playingId
          return (
            <div
              key={album.service_id}
              data-testid={`album-item-${album.service_id}`}
              onClick={() => onPlay(album.service_id)}
              className="relative hover:z-10 cursor-pointer will-change-transform hover:scale-105 hover:brightness-110 active:scale-95 active:opacity-80 transition-all duration-200 ease-out"
            >
              <div className={`relative rounded-md${isPlaying ? ' now-playing-art' : ''}`}>
                {album.image_url ? (
                  <img {...albumArtProps(album.image_url, '(max-width: 768px) 33vw, 9vw')} loading="lazy" decoding="async" alt={album.name} className="w-full aspect-square rounded-md object-cover block" />
                ) : (
                  <div className="w-full aspect-square rounded-md bg-surface-2" />
                )}
                {isPlaying && <NowPlayingBadge paused={playbackPaused} className="absolute bottom-1.5 right-1.5" />}
              </div>
            </div>
          )
        }}
      />
    </div>
  )
}

const TABS = [
  { id: 'played', label: 'Recently Played', shortLabel: 'Played' },
  { id: 'added', label: 'Recently Added', shortLabel: 'Added' },
  { id: 'recommended', label: 'Related', shortLabel: 'Related' },
  { id: 'rediscover', label: 'Lost', shortLabel: 'Lost' },
]

export default function HomePage({ onPlay, session, playingId = null, playbackPaused = false }) {
  const isMobile = useIsMobile()
  const userId = session?.user?.id ?? null
  // Last Home data, shown at once while it refreshes in the background (#232).
  const [data, setData] = useState(() => readHomeCache(userId))
  const [loading, setLoading] = useState(() => data === null)
  const [activeTab, setActiveTab] = useState('played')

  useEffect(() => {
    let cancelled = false
    apiFetch('/home', {}, session)
      .then(r => r.json())
      .then(d => {
        if (cancelled) return
        setData(writeHomeCache(userId, d))
        setLoading(false)
      })
      .catch(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  if (loading) return <p className="p-6 text-text-dim">Loading...</p>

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
      <div className="flex flex-col h-full">
        <TabBar
          tabs={TABS.map(t => ({ id: t.id, label: t.shortLabel }))}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />
        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain prompt-row-scroll">
          <AlbumList key={activeTab} albums={sections[activeTab]} onPlay={onPlay} playingId={playingId} playbackPaused={playbackPaused} restoreKey={`home:${activeTab}`} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full">
      {TABS.map((tab, i) => (
        <div key={tab.id} className="flex-1 flex flex-col">
          <div className="px-4 py-2 text-base font-bold font-mono tracking-widest uppercase text-text text-center flex-shrink-0 flex items-center justify-center" style={{ height: 40 }}>{tab.label}</div>
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain prompt-row-scroll">
            <AlbumList albums={sections[tab.id]} onPlay={onPlay} playingId={playingId} playbackPaused={playbackPaused} restoreKey={`home:${tab.id}`} />
          </div>
        </div>
      ))}
    </div>
  )
}
