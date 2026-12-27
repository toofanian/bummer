// Live album search against MusicBrainz, from the browser (#397, first build
// PR). A test page in the secret demo menu so search can be tried on a real
// phone before the real search screens land. Demo builds only.

import { useEffect, useState } from 'react'
import { SearchIcon } from 'lucide-react'
import PageBar from '../components/PageBar'
import { useCatalogSearch } from '../hooks/useCatalogSearch'
import { mbidFromKey, musicbrainz } from '../lib/musicbrainz'

const LINK_NAMES = {
  spotify: 'Spotify',
  apple_music: 'Apple Music',
  bandcamp: 'Bandcamp',
  youtube_music: 'YouTube Music',
  youtube: 'YouTube',
  tidal: 'Tidal',
  deezer: 'Deezer',
}

const small = url => url?.replace(/front-500$/, 'front-250')
const year = date => (date || '').slice(0, 4)
const artistNames = album => (album.artists || []).map(a => a.name).join(', ')

function duration(ms) {
  if (ms == null) return ''
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function Cover({ src, size }) {
  const [missing, setMissing] = useState(false)
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      data-missing={missing ? 'true' : undefined}
      onError={() => setMissing(true)}
      className={`block w-full aspect-square object-cover bg-surface-2 ${missing ? 'invisible' : ''}`}
      width={size}
      height={size}
    />
  )
}

function Results({ state, onOpen }) {
  if (state.status === 'busy') return <p className="px-4 py-6 text-[15px] text-text-dim">Can't search right now</p>
  if (state.status === 'error') return <p className="px-4 py-6 text-[15px] text-text-dim">Search didn't work</p>
  if (state.status === 'done' && !state.albums.length) return <p className="px-4 py-6 text-[15px] text-text-dim">No albums found</p>
  return (
    <div className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-x-3 gap-y-4 px-4 pt-3 pb-10 ${state.status === 'loading' ? 'opacity-60' : ''}`}>
      {state.albums.map(album => (
        <button
          key={album.service_id}
          type="button"
          onClick={() => onOpen(album)}
          className="text-left bg-transparent border-none p-0 rounded-none cursor-pointer min-w-0"
        >
          <div className="bg-surface-2"><Cover src={small(album.image_url)} size={250} /></div>
          <div className="mt-1.5 text-[14px] font-semibold text-text truncate">{album.name}</div>
          <div className="text-[13px] text-text-dim truncate">{artistNames(album)}</div>
        </button>
      ))}
    </div>
  )
}

function AlbumDetail({ album, client, onBack, saved }) {
  const [detail, setDetail] = useState({ status: 'loading', data: null })
  useEffect(() => {
    let live = true
    client.getAlbum(mbidFromKey(album.service_id)).then(
      data => { if (live) setDetail({ status: 'done', data }) },
      () => { if (live) setDetail({ status: 'error', data: null }) },
    )
    return () => { live = false }
  }, [album.service_id, client])
  const full = detail.data?.album || album
  return (
    <div className="absolute inset-0 z-[41] bg-bg text-text flex flex-col overflow-hidden">
      <PageBar title="Album" backLabel="Search" onBack={onBack} />
      <div className="flex-1 overflow-y-auto overscroll-y-contain">
        <div className="px-4 pt-4 md:flex md:gap-6">
          <div className="w-full max-w-[320px] mx-auto md:mx-0 md:w-[280px] flex-shrink-0 bg-surface-2">
            <Cover src={full.image_url} size={500} />
          </div>
          <div className="min-w-0 mt-4 md:mt-0">
            <h1 className="text-[22px] font-semibold leading-tight">{full.name}</h1>
            <div className="text-[16px] text-text-dim mt-1">{artistNames(full)}</div>
            <div className="flex flex-wrap gap-x-3 text-[14px] text-text-dim mt-2">
              {year(full.release_date) && <span>{year(full.release_date)}</span>}
              {full.label && <span>{full.label}</span>}
              {full.genres?.length > 0 && <span>{full.genres.slice(0, 3).join(', ')}</span>}
            </div>
            {saved && (
              <button
                type="button"
                onClick={() => (saved.isSaved(full.service_id) ? saved.removeSavedAlbum(full.service_id) : saved.saveAlbum(full))}
                className={`mt-4 h-10 px-4 text-[14px] font-semibold rounded border cursor-pointer ${saved.isSaved(full.service_id) ? 'bg-transparent border-border text-text' : 'bg-accent border-accent text-black'}`}
              >
                {saved.isSaved(full.service_id) ? 'In your library' : 'Add to library'}
              </button>
            )}
            {detail.data?.links?.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {detail.data.links.map(l => (
                  <a key={l.service} href={l.url} target="_blank" rel="noreferrer" className="px-3 py-1.5 text-[13px] font-semibold bg-surface-2 border border-border rounded text-text no-underline">
                    {LINK_NAMES[l.service] || l.service}
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
        {detail.status === 'loading' && <p className="px-4 py-6 text-[15px] text-text-dim">Loading tracks…</p>}
        {detail.status === 'error' && <p className="px-4 py-6 text-[15px] text-text-dim">Couldn't load this album</p>}
        {detail.data && (
          <ol className="list-none m-0 px-4 pt-4 pb-10">
            {detail.data.tracks.map(t => (
              <li key={t.service_id} className="flex items-baseline gap-3 py-2 border-b border-border text-[15px]">
                <span className="w-6 text-right text-text-dim tabular-nums">{t.track_number}</span>
                <span className="flex-1 min-w-0 truncate">{t.name}</span>
                <span className="text-text-dim tabular-nums">{duration(t.duration_ms)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}

export default function CatalogProbe({ onClose, client = musicbrainz, delayMs, saved = null }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(null)
  const state = useCatalogSearch(text, delayMs == null ? { client } : { client, delayMs })
  if (open) return <AlbumDetail album={open} client={client} saved={saved} onBack={() => setOpen(null)} />
  return (
    <div className="absolute inset-0 z-[41] bg-bg text-text flex flex-col overflow-hidden">
      <PageBar title="Album search" backLabel="Demo data" onBack={onClose} />
      <div className="px-4 pt-3">
        <label className="flex items-center gap-2 h-10 px-3 bg-surface-2 border border-border rounded">
          <SearchIcon size={16} aria-hidden="true" className="text-text-dim" />
          <input
            type="search"
            aria-label="Search albums"
            placeholder="Search albums"
            value={text}
            onChange={e => setText(e.target.value)}
            className="flex-1 min-w-0 bg-transparent border-none outline-none text-[16px] text-text"
            autoComplete="off"
          />
        </label>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-y-contain">
        <Results state={state} onOpen={setOpen} />
      </div>
    </div>
  )
}
