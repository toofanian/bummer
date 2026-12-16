// Scroll bounce (#291): iOS (and Mac trackpads) rubber-band a scroll pane past
// its ends. A sticky bar inside that pane is dragged down with the content,
// leaving an empty band above it. So every page bar and header row sits
// outside its scroll pane, and on phones the status-bar strip above a page
// bar takes the bar's colour.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { render, screen, within } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import AlbumPage from './components/AlbumPage'
import ArtistPage from './components/ArtistPage'
import LibraryView from './components/library/LibraryView'
import PageBar from './components/PageBar'
import { groupByArtist } from './lib/artists'

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tailwind.css'), 'utf8')

const ALBUM = { service_id: 'a1', name: 'OK Computer', artists: ['Radiohead'], label: 'Parlophone', image_url: null, release_date: '1997', added_at: '2024-01-01' }
const scrolls = el => /\boverflow-y-auto\b/.test(el.className)

// The bar must not be inside any element that scrolls on a phone.
function expectOutsidePhoneScroller(bar, root) {
  for (let el = bar.parentElement; el && el !== root.parentElement; el = el.parentElement) {
    const phoneScrolls = el.className.split(/\s+/).includes('overflow-y-auto')
    expect(phoneScrolls, `bar is inside a phone scroller: ${el.className}`).toBe(false)
  }
}

beforeEach(() => {
  localStorage.clear()
  window.matchMedia = vi.fn().mockImplementation(query => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
})

describe('page bars stay put during scroll bounce (#291)', () => {
  it('album page: the bar sits above the scroll pane, which holds the tracks', () => {
    render(<AlbumPage album={ALBUM} tracks={[{ service_id: 't1', track_number: 1, name: 'Airbag', duration: '4:44' }]} onBack={vi.fn()} onPlay={vi.fn()} onPlayTrack={vi.fn()} />)
    const page = screen.getByTestId('album-page')
    const pane = screen.getByTestId('album-page-scroll')
    expect(scrolls(pane)).toBe(true)
    expect(within(pane).getByText('Airbag')).toBeInTheDocument()
    expect(within(pane).queryByTestId('page-bar')).toBeNull()
    expectOutsidePhoneScroller(screen.getByTestId('page-bar'), page)
  })

  it('artist and label pages: the bar sits above the scroll pane', () => {
    const group = groupByArtist([ALBUM]).find(g => g.name === 'Radiohead')
    render(<ArtistPage group={group} listenCounts={{}} albumCollectionMap={{}} onBack={vi.fn()} onPlay={vi.fn()} onFetchTracks={vi.fn().mockResolvedValue([])} onPlayTrack={vi.fn()} />)
    const page = screen.getByTestId('group-page')
    const pane = screen.getByTestId('group-page-scroll')
    expect(scrolls(pane)).toBe(true)
    expect(within(pane).getByRole('heading', { name: 'Radiohead' })).toBeInTheDocument()
    expect(within(pane).queryByTestId('page-bar')).toBeNull()
    expectOutsidePhoneScroller(screen.getByTestId('page-bar'), page)
  })

  it('desktop library: the tab row and the Filter heading sit above their scroll panes', () => {
    render(<LibraryView albums={[ALBUM]} folders={[]} collections={[]} collectionFoldersMap={{}} albumCollectionMap={{}} listenCounts={{}} onTabChange={vi.fn()} />)
    const list = screen.getByTestId('library-list-scroll')
    const filter = screen.getByTestId('library-filter-scroll')
    expect(scrolls(list)).toBe(true)
    expect(scrolls(filter)).toBe(true)
    expect(within(list).getByTestId('library-row-a1')).toBeInTheDocument()
    expect(within(list).queryByRole('tab', { name: /albums/i })).toBeNull()
    expect(within(filter).queryByText('Filter')).toBeNull()
  })
})

describe('status-bar strip above a page bar (#291)', () => {
  it('PageBar carries the page-bar class the strip rule keys on', () => {
    render(<PageBar title="Album info" onBack={vi.fn()} />)
    expect(screen.getByTestId('page-bar')).toHaveClass('page-bar')
  })

  it('paints only the safe-area strip in the bar colour while a page bar shows', () => {
    const rule = css.match(/\.app:has\(\.page-bar\)\s*\{[^}]*\}/)
    expect(rule).not.toBeNull()
    expect(rule[0]).toMatch(/var\(--color-bar\)/)
    expect(rule[0]).toMatch(/env\(safe-area-inset-top/)
  })
})
