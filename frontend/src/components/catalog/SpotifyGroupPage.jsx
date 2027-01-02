import { useCallback, useRef, useState } from 'react'
import PageBar from '../PageBar'
import PinnedHeader from '../PinnedHeader'
import usePinnedHeader from '../../hooks/usePinnedHeader'
import ArtistProfileImage from '../ArtistProfileImage'
import { useIsMobile } from '../../hooks/useIsMobile'
import SpotifyAlbums from './SpotifyAlbums'
import { useCatalog } from './CatalogContext'

/**
 * An artist or label that isn't in the library (#365), laid out like the
 * library's artist and label pages: the picture and name, and everything
 * Spotify has for them.
 */
export default function SpotifyGroupPage({ kind, id = null, name, imageUrl = null, onBack, backLabel = 'Back' }) {
  const { catalog } = useCatalog()
  const isMobile = useIsMobile()
  const [count, setCount] = useState(null)
  const [image, setImage] = useState(imageUrl)
  const load = useCallback(async () => {
    if (kind === 'label') return catalog.label(name)
    const res = await catalog.artist({ id, name })
    if (res.artist?.image_url) setImage(res.artist.image_url)
    return res
  }, [kind, id, name, catalog])

  const art = kind === 'artist'
    ? <ArtistProfileImage name={name} imageUrl={image} size={isMobile ? 224 : 292} />
    : (
      <div className="w-56 h-56 md:w-full md:h-auto md:aspect-square rounded-[3px] bg-surface-2 flex items-center justify-center text-text-dim font-display text-[56px] uppercase">
        {name.charAt(0)}
      </div>
    )

  // Phone (#565): the pinned strip shows once the name reaches the top.
  const thumb = kind === 'artist'
    ? <ArtistProfileImage name={name} imageUrl={image} size={40} />
    : (
      <div className="w-10 h-10 rounded-[2px] bg-surface-2 flex items-center justify-center text-text-dim font-display text-[18px] uppercase flex-shrink-0">
        {name.charAt(0)}
      </div>
    )
  const scrollRef = useRef(null)
  const nameRef = useRef(null)
  const pinned = usePinnedHeader(scrollRef, nameRef)
  const subtitle = count == null ? 'Not in your library' : `Not in your library · ${count} ${count === 1 ? 'album' : 'albums'}`

  return (
    <div data-testid="spotify-group-page" className="flex-1 min-h-0 h-full flex flex-col overflow-hidden">
      <PageBar title={kind === 'label' ? 'Label info' : 'Artist info'} backLabel={backLabel} onBack={onBack} />
      <div className="relative flex-1 min-h-0 flex flex-col">
      <PinnedHeader testId="group-compact-header" shown={pinned} thumb={thumb} title={name} subtitle={subtitle} />
      <div ref={scrollRef} data-testid="group-page-scroll" data-nav-scroll="group" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain md:overflow-hidden md:flex md:flex-col">
        <div className="flex flex-col md:grid md:grid-cols-[340px_minmax(0,1fr)] md:flex-1 md:min-h-0">
          <aside className="px-5 pt-4 md:px-6 md:pt-5 md:pb-8 md:col-start-1 md:row-start-1 md:overflow-y-auto md:border-r md:border-border">
            <div className="mt-1 flex justify-center md:block">{art}</div>
            <div className="text-center md:text-left">
              <h2 ref={nameRef} className="font-display font-normal text-[22px] uppercase tracking-[0.02em] leading-[1.1] mt-4 text-text break-words">{name}</h2>
              <div className="text-base text-text-dim mt-1">{subtitle}</div>
            </div>
          </aside>
          <section aria-label="Albums" data-nav-scroll="group-albums" className="min-w-0 px-4 md:px-6 pt-5 pb-40 md:pb-8 md:col-start-2 md:row-start-1 md:overflow-y-auto md:overscroll-y-contain">
            <SpotifyAlbums
              load={load}
              onLoaded={(n, complete) => setCount(complete === false ? `${n}+` : n)}
              showArtist={kind === 'label'}
              emptyText={kind === 'label' ? 'No albums listed for this label.' : 'No albums found for this artist.'}
            />
          </section>
        </div>
      </div>
      </div>
    </div>
  )
}
