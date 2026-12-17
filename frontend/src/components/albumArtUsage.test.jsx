// Covers are right-sized (#232): list thumbnails get a Spotify srcset so the
// browser loads the 64/300px cover instead of the 640px one.
// Covers in scrolling lists load as soon as their row mounts (#338): the lists
// are virtualized, so only rows near the screen exist, and loading="lazy" made
// iOS wait until a cover was almost on screen, so covers popped in mid-scroll.
// Until it arrives, a cover shows a grey square, not a hole.
import { render, screen } from '@testing-library/react'
import AlbumTable from './AlbumTable'
import MobileAlbumCard from './MobileAlbumCard'
import CoverMosaic from './CoverMosaic'
import LibraryView from './library/LibraryView'
import { useIsMobile } from '../hooks/useIsMobile'

vi.mock('../hooks/useIsMobile', () => ({ useIsMobile: vi.fn().mockReturnValue(false) }))

const HASH = '6c0b5c8b0d6f1b3f4e1b5a1a2a3a4a5a6a7a8a9a'
const BIG = `https://i.scdn.co/image/ab67616d0000b273${HASH}`
const MID = `https://i.scdn.co/image/ab67616d00001e02${HASH}`
const SMALL = `https://i.scdn.co/image/ab67616d00004851${HASH}`
const ALBUM = { service_id: 'a1', name: 'Cover Test', artists: ['X'], image_url: BIG, added_at: '2024-01-01T00:00:00Z' }

function expectRightSized(img) {
  expect(img.getAttribute('src')).toBe(MID)
  expect(img.getAttribute('srcset')).toContain(`${SMALL} 64w`)
  expect(img.getAttribute('sizes')).toBeTruthy()
}

function expectEager(img) {
  // Decoded as soon as it mounts, so it is ready before it is painted (#338).
  expect(decoded).toContain(img)
  expect(img).not.toHaveAttribute('loading', 'lazy')
  expect(img).not.toHaveAttribute('decoding', 'async')
  expect(img.className).toMatch(/\bbg-surface-2\b/)
}

let decoded = []
beforeEach(() => {
  localStorage.clear()
  decoded = []
  HTMLImageElement.prototype.decode = vi.fn(function () { decoded.push(this); return Promise.resolve() })
})
afterEach(() => { delete HTMLImageElement.prototype.decode })

describe('album art sizing', () => {
  it('desktop album rows', () => {
    useIsMobile.mockReturnValue(false)
    render(<AlbumTable albums={[ALBUM]} />)
    expectRightSized(screen.getByAltText('Cover Test'))
    expectEager(screen.getByAltText('Cover Test'))
  })

  it('mobile album cards', () => {
    render(<MobileAlbumCard album={ALBUM} />)
    expectRightSized(screen.getByAltText('Cover Test'))
    expectEager(screen.getByAltText('Cover Test'))
  })

  it('cover mosaics', () => {
    // A page header, not a scrolling list: lazy is fine here.
    render(<CoverMosaic covers={[{ key: 'a1', src: BIG, alt: 'Cover Test' }]} />)
    expectRightSized(screen.getByAltText('Cover Test'))
    expect(screen.getByAltText('Cover Test')).toHaveAttribute('loading', 'lazy')
  })


  describe('scrolling lists load covers eagerly (#338)', () => {
    const albums = [ALBUM, { ...ALBUM, service_id: 'a2', name: 'Second', artists: ['Y'] }]
    const libraryCovers = () => [...document.querySelectorAll('img')].filter(i => i.getAttribute('src') === MID)

    it.each(['list', 'grid'])('Library albums (%s)', mode => {
      localStorage.setItem('library_view_mode', mode)
      render(<LibraryView albums={albums} folders={[]} collections={[]} collectionFoldersMap={{}} albumCollectionMap={{}} />)
      expect(libraryCovers().length).toBeGreaterThan(0)
      libraryCovers().forEach(expectEager)
      // Grid tiles never load the 640px cover (#338).
      libraryCovers().forEach(img => expect(img.getAttribute('srcset')).not.toContain(BIG))
    })

    it.each(['list', 'grid'])('Library labels (%s)', mode => {
      localStorage.setItem('library_view_mode', mode)
      const labelled = albums.map(a => ({ ...a, label: 'Blue Lantern' }))
      render(<LibraryView tab="labels" albums={labelled} folders={[]} collections={[]} collectionFoldersMap={{}} albumCollectionMap={{}} />)
      expect(libraryCovers().length).toBeGreaterThan(0)
      libraryCovers().forEach(expectEager)
    })

    it.each(['list', 'grid'])('Library artists (%s)', mode => {
      localStorage.setItem('library_view_mode', mode)
      const PHOTO = 'https://i.scdn.co/image/ab676161000051746c0b5c8b0d6f1b3f4e1b5a1a2a3a4a5a6a7a8a9a'
      render(<LibraryView tab="artists" artistImages={{ X: PHOTO, Y: PHOTO }} albums={albums} folders={[]} collections={[]} collectionFoldersMap={{}} albumCollectionMap={{}} />)
      const photos = [...document.querySelectorAll('img')].filter(i => i.getAttribute('srcset')?.includes('ab676161'))
      expect(photos.length).toBeGreaterThan(0)
      photos.forEach(expectEager)
      photos.forEach(img => expect(img.getAttribute('srcset')).not.toContain('ab6761610000e5eb'))
    })
  })
})
