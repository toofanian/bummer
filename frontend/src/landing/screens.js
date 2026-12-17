// Screenshot slots on the landing page (#368). Each slot loads
// /screenshots/landing/<file> (frontend/public/screenshots/landing/). Until
// that file exists the page shows a labelled placeholder with the file name,
// the size to shoot at and what to show, so screenshots can be dropped in
// without touching code. A file ending in .mp4 or .webm plays as a muted
// looping clip instead (for short demos).
export const DESKTOP = { width: 1512, height: 908, device: 'desktop' }
export const PHONE = { width: 1179, height: 2556, device: 'phone' }

export const SCREENS = [
  {
    id: 'hero-desktop', file: 'home-desktop.png', ...DESKTOP,
    alt: 'Bummer Home on a Mac: Added, Played, Related and Lost side by side',
    shoot: 'Home, desktop, dark mode',
  },
  {
    id: 'hero-phone', file: 'now-playing-phone.png', ...PHONE,
    alt: 'Bummer on iPhone: the now playing screen',
    shoot: 'Now playing, full screen, iPhone',
  },
  {
    id: 'home', file: 'home-phone.png', ...PHONE,
    alt: 'Bummer Home on iPhone, on the Added tab',
    shoot: 'Home on iPhone, Added tab',
  },
  {
    id: 'library', file: 'library.png', ...DESKTOP,
    alt: 'The Library: every saved album, sorted by date added',
    shoot: 'Library, Albums, sorted by Added',
  },
  {
    id: 'tags', file: 'tags.png', ...DESKTOP,
    alt: 'The Library filtered to one tag',
    shoot: 'Library filtered to a tag, filter panel open',
  },
  {
    id: 'album', file: 'album.png', ...DESKTOP,
    alt: 'An album page with its tracklist, label and credits',
    shoot: 'An album page while it plays',
  },
  {
    id: 'digest', file: 'digest.png', ...DESKTOP,
    alt: 'The Digest: albums added and removed, week by week',
    shoot: 'Digest, Changes',
  },
]

export const screenById = (screens, id) => screens.find(s => s.id === id)
