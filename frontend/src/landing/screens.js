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
    id: 'hero-desktop', file: 'home-desktop.jpg', ...DESKTOP,
    alt: 'Bummer Home on a Mac: Added, Played, Related and Lost side by side',
    shoot: 'Home, desktop, dark mode',
  },
  {
    id: 'hero-phone', file: 'now-playing-phone.jpg', ...PHONE,
    alt: 'Bummer on iPhone: the now playing screen',
    shoot: 'Now playing, full screen, iPhone',
  },
  // Tour slides: each screen has a phone and a desktop shot, picked by the
  // tour's Mobile / Desktop switch.
  {
    id: 'home', file: 'home-phone.jpg', ...PHONE,
    alt: 'Bummer Home on iPhone, on the Played tab',
    shoot: 'Home on iPhone, Played tab',
  },
  {
    id: 'home-desktop', file: 'home-desktop.jpg', ...DESKTOP,
    alt: 'Bummer Home on a Mac: Added, Played, Related and Lost side by side',
    shoot: 'Home, desktop, dark mode',
  },
  {
    id: 'library-phone', file: 'library-phone.jpg', ...PHONE,
    alt: 'The Library on iPhone, as a grid of album covers',
    shoot: 'Library on iPhone, grid view',
  },
  {
    id: 'library', file: 'library.jpg', ...DESKTOP,
    alt: 'The Library: every saved album, sorted by date added',
    shoot: 'Library list, sorted by Added',
  },
  {
    id: 'tags-phone', file: 'tags-phone.jpg', ...PHONE,
    alt: 'The Library filter on iPhone with one tag picked',
    shoot: 'Library filter sheet on iPhone, one tag picked',
  },
  {
    id: 'tags', file: 'tags.jpg', ...DESKTOP,
    alt: 'The Library filtered to one tag',
    shoot: 'Library filtered to a tag, filter panel open',
  },
  {
    id: 'digest-phone', file: 'digest-phone.jpg', ...PHONE,
    alt: 'The Digest on iPhone: albums added and removed, day by day',
    shoot: 'Digest on iPhone, Changes',
  },
  {
    id: 'digest', file: 'digest.jpg', ...DESKTOP,
    alt: 'The Digest: albums added and removed, week by week',
    shoot: 'Digest, Changes',
  },
]

export const screenById = (screens, id) => screens.find(s => s.id === id)
