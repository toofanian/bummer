// Demo artist photos and label logos are SVG data URIs (seed.js; album covers
// were too until #378). An
// iPhone redraws an SVG <img> each time that part of the page is painted, and
// while scrolling it paints new parts of the page constantly, so in previews
// covers popped in as they came on screen (#338). Real Spotify covers are
// bitmaps, drawn once and reused. This draws each SVG once into a bitmap and
// swaps the bitmap's URL into demo responses, so previews scroll like the app.

const SVG_URI = /data:image\/svg\+xml[^"\\]+/g
const LONG_SIDE = 300

function browserLoadImage(uri) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = uri
  })
}

function browserCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

export function createCoverRasterizer({
  loadImage = browserLoadImage,
  makeCanvas = browserCanvas,
  toUrl = blob => URL.createObjectURL(blob),
  onRaster = () => {},
  timeoutMs = 2000,
} = {}) {
  const done = new Map() // svg uri -> bitmap url, or null when it failed
  const pending = new Map() // svg uri -> promise

  function rasterize(uri) {
    if (done.has(uri)) return Promise.resolve()
    if (pending.has(uri)) return pending.get(uri)
    const p = loadImage(uri)
      .then(img => {
        const w0 = img.naturalWidth || LONG_SIDE
        const h0 = img.naturalHeight || LONG_SIDE
        const scale = LONG_SIDE / Math.max(w0, h0)
        const w = Math.round(w0 * scale)
        const h = Math.round(h0 * scale)
        const canvas = makeCanvas(w, h)
        canvas.getContext('2d').drawImage(img, 0, 0, w, h)
        // Square art (covers, artist photos) is opaque: JPEG encodes far
        // faster than PNG. Logos keep their transparency.
        const type = w === h ? 'image/jpeg' : 'image/png'
        return new Promise(resolve => canvas.toBlob(resolve, type, 0.9))
      })
      .then(blob => {
        const url = blob ? toUrl(blob) : null
        done.set(uri, url)
        // Large views (album page, now playing) go back to the sharp SVG.
        if (url) onRaster(url, uri)
      })
      .catch(() => { done.set(uri, null) })
      .finally(() => pending.delete(uri))
    pending.set(uri, p)
    return p
  }

  /** The body with every SVG it holds swapped for its bitmap, once drawn. */
  async function process(body) {
    if (body == null) return body
    const text = JSON.stringify(body)
    const uris = [...new Set(text.match(SVG_URI) ?? [])]
    if (!uris.length) return body
    let timer
    await Promise.race([
      Promise.all(uris.map(rasterize)),
      new Promise(resolve => { timer = setTimeout(resolve, timeoutMs) }),
    ])
    clearTimeout(timer)
    return JSON.parse(text.replace(SVG_URI, uri => done.get(uri) ?? uri))
  }

  return { process }
}
