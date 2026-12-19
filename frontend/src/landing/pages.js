// Every path on the landing domain serves landing.html (vercel.json); the
// path picks the page (#382).
export const RELEASES_PATH = '/releases'

export function pageForPath(path = '') {
  return path.replace(/\/+$/, '') === RELEASES_PATH ? 'releases' : 'home'
}
