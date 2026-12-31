// Spotify serves every album cover at 640, 300 and 64px. The size is encoded
// in the URL's first 16 hex characters after "ab67616d", so the same cover is
// available at any of the three sizes by swapping that prefix. The library
// stores the 640px URL; small thumbnails don't need ~10x the bytes.
// Artist photos work the same way under "ab676161" (640, 320, 160px).
const SPOTIFY_IMAGE = /^https:\/\/i\.scdn\.co\/image\/(ab67616d|ab676161)([0-9a-f]{8})([0-9a-f]+)$/

const KINDS = {
  ab67616d: { codes: { 640: '0000b273', 300: '00001e02', 64: '00004851' } },
  ab676161: { codes: { 640: '0000e5eb', 320: '00005174', 160: '0000f178' } },
}

// Cover Art Archive (#397) serves each cover at 250, 500 and 1200px.
const CAA_IMAGE = /^(https:\/\/coverartarchive\.org\/release-group\/[0-9a-f-]+\/front)-(250|500|1200)$/

function parse(url) {
  if (typeof url !== 'string') return null
  const caa = CAA_IMAGE.exec(url)
  if (caa) return { sizes: [250, 500, 1200], small: 250, at: s => `${caa[1]}-${s}` }
  const m = SPOTIFY_IMAGE.exec(url)
  if (!m) return null
  const kind = KINDS[m[1]]
  if (!Object.values(kind.codes).includes(m[2])) return null
  const sizes = Object.keys(kind.codes).map(Number).sort((a, b) => a - b)
  return { sizes, small: 300, at: s => `https://i.scdn.co/image/${m[1]}${kind.codes[s]}${m[3]}` }
}

// The available size closest to `size` without going under it (else the largest).
function build({ sizes, at }, size) {
  return at(sizes.find(s => s >= size) ?? sizes[sizes.length - 1])
}

// Covers that were downscaled for lists, mapped to their full-size art. Only
// the preview demo fills this (demo/rasterCovers.js draws its SVG covers as
// 300px bitmaps); large views use the original so they stay sharp.
const fullSizes = new Map()

export function registerFullSize(url, full) {
  fullSizes.set(url, full)
}

/** The same Spotify image at the smallest size >= `size` px. Other URLs unchanged. */
export function albumArt(url, size) {
  if (size > 300 && fullSizes.has(url)) return fullSizes.get(url)
  const p = parse(url)
  return p ? build(p, size) : url
}

/**
 * <img> props for a cover shown at `display` (CSS px number, or a CSS `sizes`
 * value such as '33vw'). Spotify covers get a srcset of all three sizes so the
 * browser picks the smallest that is sharp on this screen.
 *
 * `maxSize` caps the srcset at the first size >= it. Grid tiles pass 300: on
 * a 3x phone a third-of-the-screen tile would otherwise load the 640px cover,
 * 4.5x the pixels to decode while scrolling, and iPhones decode big images
 * asynchronously as they come on screen, so covers popped in (#338).
 */
export function albumArtProps(url, display, maxSize = Infinity) {
  const p = parse(url)
  if (!p) return { src: url ?? null }
  const sizes = typeof display === 'number' ? `${display}px` : display
  const cap = p.sizes.find(s => s >= maxSize) ?? p.sizes[p.sizes.length - 1]
  const allowed = p.sizes.filter(s => s <= cap)
  const large = typeof display === 'number' && display > 300
  return {
    src: build(p, Math.min(large ? 640 : p.small, cap)),
    srcSet: allowed.map(s => `${build(p, s)} ${s}w`).join(', '),
    sizes,
  }
}

/**
 * Ref for a cover <img> in a list or grid: decode it as soon as it mounts.
 * iPhones otherwise decode an image only when it is first painted, and do it
 * asynchronously, so covers scrolled or swiped into view popped in a moment
 * late, even in tabs that were built ahead (#338). Rows are built ahead of
 * the screen (overscan, preloaded tabs), so this has them ready in time.
 */
export function decodeAhead(img) {
  img?.decode?.().catch(() => {})
}
