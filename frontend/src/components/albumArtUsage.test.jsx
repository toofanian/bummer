// Covers are right-sized (#232): list thumbnails get a Spotify srcset so the
// browser loads the 64/300px cover instead of the 640px one, and load lazily.
import { render, screen } from '@testing-library/react'
import AlbumTable from './AlbumTable'
import MobileAlbumCard from './MobileAlbumCard'
import CoverMosaic from './CoverMosaic'
import AlbumArtStrip from './AlbumArtStrip'
import CollectionCard from './CollectionCard'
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
  expect(img).toHaveAttribute('loading', 'lazy')
  expect(img).toHaveAttribute('decoding', 'async')
}

beforeEach(() => localStorage.clear())

describe('album art sizing', () => {
  it('desktop album rows', () => {
    useIsMobile.mockReturnValue(false)
    render(<AlbumTable albums={[ALBUM]} />)
    expectRightSized(screen.getByAltText('Cover Test'))
  })

  it('mobile album cards', () => {
    render(<MobileAlbumCard album={ALBUM} />)
    expectRightSized(screen.getByAltText('Cover Test'))
  })

  it('cover mosaics', () => {
    render(<CoverMosaic covers={[{ key: 'a1', src: BIG, alt: 'Cover Test' }]} />)
    expectRightSized(screen.getByAltText('Cover Test'))
  })

  it('album art strips', () => {
    render(<AlbumArtStrip albums={[ALBUM]} />)
    expectRightSized(screen.getByAltText('Cover Test'))
  })

  it('single-cover collection cards', () => {
    render(<CollectionCard collection={{ id: 'c1', name: 'C', cover_album_id: 'a1' }} albums={[ALBUM]} />)
    expectRightSized(screen.getByAltText('Cover Test'))
  })
})
