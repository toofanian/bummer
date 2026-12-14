import { useState, useEffect } from 'react'
import { apiFetch } from '../api'
import { useIsMobile } from '../hooks/useIsMobile'
import TabBar from './TabBar'
import { useLazyRender } from '../hooks/useLazyRender'

function AlbumTile({ album, onPlay, onOpenAlbum }) {
  return (
    <div
      data-testid={`album-item-${album.service_id}`}
      onClick={() => { if (onOpenAlbum) onOpenAlbum(album.service_id, album); else onPlay(album.service_id) }}
      className="relative cursor-pointer select-none [-webkit-touch-callout:none] will-change-transform hover:scale-105 hover:brightness-110 active:scale-95 active:opacity-80 transition-all duration-200 ease-out"
    >
      {album.image_url ? (
        <img src={album.image_url} alt={album.name} draggable={false} className="w-full aspect-square rounded-md object-cover block" />
      ) : (
        <div className="w-full aspect-square rounded-md bg-surface-2" />
      )}
    </div>
  )
}

function AlbumList({ albums, onPlay, onOpenAlbum }) {
  const { visible, hasMore, sentinelRef } = useLazyRender(albums)

  if (!albums || albums.length === 0) {
    return <div className="px-4 py-6 text-text-dim text-sm italic">Nothing yet</div>
  }

  return (
    <div className="grid grid-cols-3 gap-1 pt-0 px-2 pb-2">
      {visible.map(album => (
        <AlbumTile key={album.service_id} album={album} onPlay={onPlay} onOpenAlbum={onOpenAlbum} />
      ))}
      {hasMore && <div ref={sentinelRef} data-testid="load-more-sentinel" className="h-1" />}
    </div>
  )
}

const TABS = [
  { id: 'played', label: 'Recently Played', shortLabel: 'Played' },
  { id: 'added', label: 'Recently Added', shortLabel: 'Added' },
  { id: 'recommended', label: 'Related', shortLabel: 'Related' },
  { id: 'rediscover', label: 'Lost', shortLabel: 'Lost' },
]

export default function HomePage({ onPlay, session, onOpenAlbum }) {
  const isMobile = useIsMobile()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('played')

  useEffect(() => {
    apiFetch('/home', {}, session)
      .then(r => r.json())
      .then(d => { setData(d); setLoading(false) })
      .catch(() => setLoading(false))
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
          <AlbumList albums={sections[activeTab]} onPlay={onPlay} onOpenAlbum={onOpenAlbum} />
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
            <AlbumList albums={sections[tab.id]} onPlay={onPlay} onOpenAlbum={onOpenAlbum} />
          </div>
        </div>
      ))}
    </div>
  )
}
