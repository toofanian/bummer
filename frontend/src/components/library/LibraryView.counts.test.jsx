// The filter's counts are worked out only while the filter shows (#496):
// on the phone it's a sheet, closed most of the time, and each library change
// (saving an album) used to recount every group for it.
import { it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const spy = vi.hoisted(() => ({ facetCounts: null }))
vi.mock('../../lib/libraryFilter', async importOriginal => {
  const real = await importOriginal()
  spy.facetCounts = vi.fn(real.facetCounts)
  return { ...real, facetCounts: spy.facetCounts }
})

import LibraryView from './LibraryView'

const albums = [
  { service_id: 'a1', name: 'Brass Republic', artists: ['Kwame Asante'], label: 'Blue Lantern', release_date: '2018-03-01', added_at: '2026-12-14T10:00:00Z', image_url: null },
  { service_id: 'a2', name: 'Quarry', artists: ['Basalt'], label: 'Gravel Pit Records', release_date: '2013', added_at: '2026-11-22T10:00:00Z', image_url: null },
]

function setMobile(matches) {
  window.matchMedia = vi.fn().mockImplementation(query => ({ matches, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
}

beforeEach(() => spy.facetCounts.mockClear())

it('phone: no counting while the filter sheet is closed; counts when it opens', () => {
  setMobile(true)
  const props = { folders: [], collections: [], collectionFoldersMap: {}, albumCollectionMap: {}, onOpenAlbum: vi.fn() }
  const { rerender } = render(<LibraryView albums={albums} {...props} />)
  rerender(<LibraryView albums={[...albums]} {...props} />)
  expect(spy.facetCounts).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /^Filter/ }))
  expect(spy.facetCounts).toHaveBeenCalled()
})

it('desktop: the filter is always beside the list, so it counts', () => {
  setMobile(false)
  render(<LibraryView albums={albums} folders={[]} collections={[]} collectionFoldersMap={{}} albumCollectionMap={{}} onOpenAlbum={vi.fn()} />)
  expect(spy.facetCounts).toHaveBeenCalled()
})
