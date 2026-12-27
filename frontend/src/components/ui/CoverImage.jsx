import { useState } from 'react'
import { albumArtProps, decodeAhead } from '../../lib/albumArt'
import NoCover from './NoCover'

/**
 * An album cover in a grid (#397). Catalogue albums often have no art, and
 * Cover Art Archive answers those with a 404, so a cover that fails to load
 * shows the no-cover square instead of a broken image.
 */
export default function CoverImage({ url, name, display, maxSize = 500, className = 'w-full h-full' }) {
  const [failed, setFailed] = useState(null)
  if (!url || failed === url) return <NoCover name={name} className={className} />
  return (
    <img
      ref={decodeAhead}
      {...albumArtProps(url, display, maxSize)}
      alt=""
      className={`${className} object-cover`}
      onError={() => setFailed(url)}
    />
  )
}
