import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor, act, cleanup } from '@testing-library/react'
import { useState } from 'react'
import LibraryView from './LibraryView'
import { swipeToPage } from '../../test/swipe'

function setMobile(matches) {
  window.matchMedia = vi.fn().mockImplementation(query => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

const albums = [
  { service_id: 'a1', name: 'Brass Republic', artists: ['Kwame Asante'], label: 'Blue Lantern', release_date: '2018-03-01', added_at: '2026-12-14T10:00:00Z', image_url: null },
  { service_id: 'a2', name: 'Quarry', artists: ['Basalt'], label: 'Gravel Pit Records', release_date: '2013', added_at: '2026-11-22T10:00:00Z', image_url: null },
  { service_id: 'a3', name: 'Anatolia', artists: ['Yusuf Demir'], label: null, release_date: '2019', added_at: '2026-10-15T10:00:00Z', image_url: null },
]
const folders = [{ id: 'f-moods', name: 'Moods', parent_tag_id: null, position: 0 }]
const collections = [
  { id: 't-calm', name: 'Calm', album_count: 1 },
  { id: 't-love', name: 'Everything I love', album_count: 2 },
]
const collectionFoldersMap = { 't-calm': ['f-moods'] }
const albumCollectionMap = { a1: ['t-calm', 't-love'], a2: ['t-love'] }

function renderView(props = {}) {
  const handlers = {
    onOpenAlbum: vi.fn(),
    onArtistClick: vi.fn(),
    onLabelClick: vi.fn(),
    onEditTags: vi.fn(),
    onCreateTag: vi.fn(),
    onCreateFolder: vi.fn(),
    onOpenArtist: vi.fn(),
    onOpenLabel: vi.fn(),
    onDeleteTag: vi.fn(),
    onTabChange: vi.fn(),
  }
  render(
    <LibraryView
      albums={albums}
      folders={folders}
      collections={collections}
      collectionFoldersMap={collectionFoldersMap}
      albumCollectionMap={albumCollectionMap}
      listenCounts={{ a1: 3, a2: 12 }}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

function cleanupAndRender(props) { cleanup(); return renderView(props) }

const rowNames = () => screen.getAllByTestId(/^library-row-/).map(r => r.getAttribute('data-testid').replace('library-row-', ''))

beforeEach(() => {
  localStorage.clear()
  setMobile(false)
})

describe('LibraryView (desktop)', () => {
  it('clicking the open Albums tab again scrolls the list to the top (#343)', () => {
    renderView({ tab: 'albums' })
    const list = screen.getByTestId('library-list-scroll')
    let top = 500
    Object.defineProperty(list, 'scrollTop', { get: () => top, set: v => { top = v }, configurable: true })
    list.scrollTo = ({ top: t }) => { top = t }
    fireEvent.click(screen.getByRole('tab', { name: 'Albums' }))
    expect(top).toBe(0)
  })

  it('opens on every album, organized by None: one flat list, A–Z by title', () => {
    renderView()
    expect(screen.queryByRole('list', { name: 'Active filters' })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Albums' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('radio', { name: 'Title' })).not.toBeInTheDocument()
    expect(rowNames()).toEqual(['a3', 'a1', 'a2'])
    expect(screen.queryAllByTestId(/^library-group-/)).toHaveLength(1)
    // The single column bar has no group title.
    const bar = screen.getByTestId('library-group-all')
    expect(within(bar).getByText('Year')).toBeInTheDocument()
    expect(within(bar).getByText('Tags')).toBeInTheDocument()
  })

  it('shows year, short added date, plays and a tag count per row', () => {
    renderView()
    const row = screen.getByTestId('library-row-a1')
    expect(row).toHaveTextContent('2018')
    expect(row).toHaveTextContent('Dec 14, 2026')
    expect(row).toHaveTextContent('3')
    expect(within(row).getByRole('button', { name: '2 tags' })).toHaveTextContent('2')
    expect(within(screen.getByTestId('library-row-a3')).getByRole('button', { name: 'Add tag' }).querySelector('[data-placeholder="tag"]')).not.toBeNull()
  })

  it('links the artist and the label separately', () => {
    const h = renderView()
    const row = screen.getByTestId('library-row-a2')
    fireEvent.click(within(row).getByRole('button', { name: 'Basalt' }))
    expect(h.onArtistClick).toHaveBeenCalledWith('Basalt')
    fireEvent.click(within(row).getByRole('button', { name: 'Gravel Pit Records' }))
    expect(h.onLabelClick).toHaveBeenCalledWith('Gravel Pit Records', albums[1])
    expect(h.onOpenAlbum).not.toHaveBeenCalled()
  })

  it('opens the album on a row click and the tag picker from the badge', () => {
    const h = renderView()
    fireEvent.click(screen.getByTestId('library-row-a2'))
    expect(h.onOpenAlbum).toHaveBeenCalledWith('a2', albums[1])
    fireEvent.click(within(screen.getByTestId('library-row-a1')).getByRole('button', { name: '2 tags' }))
    expect(h.onEditTags).toHaveBeenCalledWith(albums[0], expect.any(HTMLElement))
    expect(h.onOpenAlbum).toHaveBeenCalledTimes(1)
  })

  it('sorts by the picked option without group bars', () => {
    renderView()
    fireEvent.click(screen.getByRole('radio', { name: 'Added' }))
    expect(rowNames().sort()).toEqual(['a1', 'a2', 'a3'])
    expect(screen.getAllByTestId(/^library-group-/).map(g => g.getAttribute('data-testid'))).toEqual(['library-group-all'])
    expect(localStorage.getItem('library_organize')).toBe('added')
    fireEvent.click(screen.getByRole('radio', { name: 'Year' }))
    expect(rowNames()).toEqual(['a3', 'a1', 'a2'])
    fireEvent.click(screen.getByRole('radio', { name: 'Plays' }))
    expect(rowNames()).toEqual(['a2', 'a1', 'a3'])
    fireEvent.click(screen.getByRole('radio', { name: 'Artist' }))
    expect(rowNames()).toEqual(['a2', 'a1', 'a3'])
    expect(screen.getAllByTestId(/^library-group-/)).toHaveLength(1)
  })

  it('filters by a tag or a folder from the sidebar tree', () => {
    renderView()
    const tree = screen.getByRole('tree', { name: 'Tags' })
    fireEvent.click(within(tree).getByText('Everything I love'))
    expect(rowNames()).toEqual(['a1', 'a2'])
    fireEvent.click(within(tree).getByText('Moods'))
    // Picking a folder also opens it, so its tags show.
    expect(within(tree).getByText('Calm')).toBeInTheDocument()
    // Several picks in one tab: either one lets an album through. The newest
    // pick comes in at the start of the row.
    expect(screen.getAllByRole('button', { name: /^Remove / }).map(b => b.getAttribute('aria-label'))).toEqual(['Remove Moods', 'Remove Everything I love'])
    expect(rowNames()).toEqual(['a1', 'a2'])
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(rowNames()).toEqual(['a3', 'a1', 'a2'])
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
  })

  it('combines picks across tabs, shows them above the list and removes one (#439)', () => {
    renderView()
    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText('Everything I love'))
    fireEvent.click(screen.getByRole('tab', { name: 'Decades' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Decades' })).getByRole('button', { name: '2010s' }))
    expect(rowNames()).toEqual(['a1', 'a2'])
    expect(screen.getByRole('tab', { name: 'Tags (1)' })).toBeInTheDocument()
    const picks = screen.getByRole('list', { name: 'Active filters' })
    expect(within(picks).getAllByRole('listitem').map(li => li.textContent)).toEqual(['2010s', 'Everything I love'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove Everything I love' }))
    expect(rowNames()).toEqual(['a3', 'a1', 'a2'])
  })

  it('counts each tab over what the other tabs pick (#439)', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Expand Moods' }))
    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText('Calm'))
    fireEvent.click(screen.getByRole('tab', { name: 'Decades' }))
    // Only a1 is Calm.
    expect(within(screen.getByRole('group', { name: 'Decades' })).getByRole('button', { name: '2010s' }).textContent).toBe('2010s1')
  })

  it('keeps tags in no folder under an open "No folder", and expands a folder to show its tags', () => {
    renderView()
    const tree = screen.getByRole('tree', { name: 'Tags' })
    expect(within(tree).getByText('No folder')).toBeInTheDocument()
    expect(within(tree).getByText('Everything I love')).toBeInTheDocument()
    expect(within(tree).queryByText('Calm')).not.toBeInTheDocument()
    fireEvent.click(within(tree).getByRole('button', { name: 'Expand Moods' }))
    expect(within(tree).getByText('Calm')).toBeInTheDocument()
  })

  it('one field over the tag tree finds tags and makes them (#462)', () => {
    const h = renderView()
    const field = screen.getByRole('textbox', { name: 'Search tags' })
    fireEvent.change(field, { target: { value: 'cal' } })
    // Matches show flat, one line each, with their folders as a breadcrumb.
    expect(screen.queryByRole('tree', { name: 'Tags' })).not.toBeInTheDocument()
    const results = screen.getByRole('list', { name: 'Matching tags' })
    const calm = within(results).getByRole('button', { name: /^Calm/ })
    expect(within(calm).getByTestId('tag-path')).toHaveTextContent('Moods')
    expect(within(results).queryByText('Everything I love')).not.toBeInTheDocument()
    // Picking the match filters by it, like any tag.
    fireEvent.click(calm)
    expect(within(screen.getByRole('list', { name: 'Active filters' })).getByRole('button', { name: 'Remove Calm' })).toBeInTheDocument()
    expect(h.onCreateTag).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: 'calm' } })
    expect(screen.queryByRole('button', { name: /^Create tag/ })).not.toBeInTheDocument()
    fireEvent.change(field, { target: { value: 'Late night' } })
    expect(screen.getByText('No tags match.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create tag “Late night”' }))
    expect(h.onCreateTag).toHaveBeenCalledWith('Late night', null)
    expect(field).toHaveValue('')
  })

  it('New tag in the + menu goes to the same field', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Add tag or folder' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'New tag' }))
    expect(screen.getByRole('textbox', { name: 'Search tags' })).toHaveFocus()
    expect(screen.queryByPlaceholderText('New tag name')).not.toBeInTheDocument()
  })

  it('makes a tag inside the folder that is picked', () => {
    const h = renderView()
    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText('Moods'))
    const field = screen.getByRole('textbox', { name: 'Search tags' })
    fireEvent.change(field, { target: { value: 'Rainy day' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(h.onCreateTag).toHaveBeenCalledWith('Rainy day', 'f-moods')
  })

  it('a new folder has a Create button and survives the keyboard closing', () => {
    const h = renderView()
    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText('Moods'))
    fireEvent.click(screen.getByRole('button', { name: 'Add tag or folder' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'New folder' }))
    const input = screen.getByPlaceholderText('New folder name')
    fireEvent.change(input, { target: { value: 'Rainy' } })
    fireEvent.blur(input)
    expect(screen.getByPlaceholderText('New folder name')).toHaveValue('Rainy')
    fireEvent.click(screen.getByRole('button', { name: 'Create folder “Rainy”' }))
    expect(h.onCreateFolder).toHaveBeenCalledWith('Rainy', 'f-moods')
    expect(screen.queryByPlaceholderText('New folder name')).not.toBeInTheDocument()
  })

  it('deletes a tag from its menu', () => {
    const h = renderView()
    fireEvent.click(screen.getByRole('button', { name: 'More for Everything I love' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete tag' }))
    expect(h.onDeleteTag).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete “Everything I love”?' }))
    expect(h.onDeleteTag).toHaveBeenCalledWith('t-love')
  })

  it('filters by a built-in decade and genre, set apart from tags', () => {
    renderView({ artistGenres: { 'Kwame Asante': ['afrobeat', 'jazz'], Basalt: ['jazz'], 'Yusuf Demir': ['jazz'] } })
    expect(within(screen.getByRole('tablist', { name: 'Filter by' })).getAllByRole('tab').map(t => t.textContent)).toEqual(['Tags', 'Rotation', 'Genres', 'Decades'])
    fireEvent.click(screen.getByRole('tab', { name: 'Decades' }))
    const decades = screen.getByRole('group', { name: 'Decades' })
    expect(within(decades).getAllByRole('button').map(b => b.textContent)).toEqual(['2010s3'])
    fireEvent.click(within(decades).getByRole('button', { name: '2010s' }))
    expect(rowNames()).toEqual(['a3', 'a1', 'a2'])
    fireEvent.click(screen.getByRole('tab', { name: 'Genres' }))
    const genres = screen.getByRole('group', { name: 'Genres' })
    // Spotify's own genres, as chips with album counts; afrobeat has only one album.
    expect(within(genres).getAllByRole('button').map(b => b.textContent)).toEqual(['Jazz3'])
    fireEvent.click(within(genres).getByRole('button', { name: 'Jazz' }))
    expect(within(genres).getByRole('button', { name: 'Jazz' })).toHaveAttribute('aria-pressed', 'true')
    expect(rowNames()).toHaveLength(3)
  })

  it('filters by rotation from chips with counts, Unassigned included (#312)', () => {
    renderView({ rotationMap: { a1: 'core', a2: 'low' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Rotation' }))
    const group = screen.getByRole('group', { name: 'Rotation' })
    expect(within(group).getAllByRole('button').map(b => b.textContent)).toEqual(['Core1', 'High0', 'Low1', 'Niche0', 'Unassigned1'])
    fireEvent.click(within(group).getByRole('button', { name: 'Core' }))
    expect(within(group).getByRole('button', { name: 'Core' })).toHaveAttribute('aria-pressed', 'true')
    expect(rowNames()).toEqual(['a1'])
    fireEvent.click(within(group).getByRole('button', { name: 'Core' }))
    fireEvent.click(within(group).getByRole('button', { name: 'Unassigned' }))
    expect(rowNames()).toEqual(['a3'])
  })

  it('shows a Rotation column, and its menu sets or clears the level (#312)', () => {
    const onSetRotation = vi.fn()
    const h = renderView({ rotationMap: { a1: 'core' }, onSetRotation })
    // Left of Tags, after Plays.
    const bar = screen.getByTestId('library-group-all')
    expect([...bar.children].map(c => c.textContent).filter(Boolean)).toEqual(['Year', 'Added', 'Plays', 'Rotation', 'Tags'])
    const row = screen.getByTestId('library-row-a1')
    const cell = within(row).getByRole('button', { name: 'Rotation: Core' })
    // A symbol, not the word.
    expect(cell).not.toHaveTextContent('Core')
    expect(cell.querySelector('[data-rotation-symbol="core"]')).not.toBeNull()
    expect(cell.parentElement.nextElementSibling).toContainElement(within(row).getByRole('button', { name: '2 tags' }))
    const none = within(screen.getByTestId('library-row-a2')).getByRole('button', { name: 'Rotation: none' })
    // A faint rotation symbol, not a dash (#472).
    expect(none).not.toHaveTextContent('—')
    expect(none.querySelector('[data-rotation-symbol="none"]')).not.toBeNull()
    fireEvent.click(cell)
    // Opening the menu doesn't open the album.
    expect(h.onOpenAlbum).not.toHaveBeenCalled()
    const menu = screen.getByRole('menu', { name: 'Rotation' })
    expect(within(menu).getAllByRole('menuitemradio').map(i => i.textContent)).toEqual(['Core', 'High', 'Low', 'Niche', 'No rotation'])
    // The picker shows each level's symbol next to its word.
    expect(within(menu).getByRole('menuitemradio', { name: 'Niche' }).querySelector('[data-rotation-symbol="situational"]')).not.toBeNull()
    expect(within(menu).getByRole('menuitemradio', { name: 'Core' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Niche' }))
    expect(onSetRotation).toHaveBeenCalledWith('a1', 'situational')
    expect(screen.queryByRole('menu', { name: 'Rotation' })).not.toBeInTheDocument()
    fireEvent.click(cell)
    fireEvent.click(within(screen.getByRole('menu', { name: 'Rotation' })).getByRole('menuitemradio', { name: 'No rotation' }))
    expect(onSetRotation).toHaveBeenLastCalledWith('a1', null)
  })

  it('closes the Rotation menu with Escape or a click outside (#312)', () => {
    renderView({ rotationMap: {}, onSetRotation: vi.fn() })
    fireEvent.click(within(screen.getByTestId('library-row-a1')).getByRole('button', { name: 'Rotation: none' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    fireEvent.click(within(screen.getByTestId('library-row-a1')).getByRole('button', { name: 'Rotation: none' }))
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('shows small covers of an artist\'s albums, only the matching ones under a filter', () => {
    renderView({ tab: 'artists', albumCollectionMap: { a2: ['t-love'] }, albums: [...albums, { ...albums[1], service_id: 'a4', name: 'Shale', image_url: 'x.jpg' }, ] })
    const strip = () => within(screen.getByTestId('artist-row-Basalt')).getByTestId('group-albums')
    expect(strip().children).toHaveLength(2)
    expect(strip()).toHaveAttribute('aria-label', '2 albums')
    expect(screen.getByTestId('artist-row-Basalt')).not.toHaveTextContent('Gravel Pit Records')
    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText('Everything I love'))
    expect(strip()).toHaveAttribute('aria-label', '1 of 2 albums')
    expect(strip().children).toHaveLength(1)
    expect(screen.queryByTestId('artist-row-Kwame Asante')).not.toBeInTheDocument()
  })

  it('ends an artist\'s album strip with a +N tile when the covers run out of room', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ ...albums[1], service_id: `m${i}`, name: `More ${i}`, image_url: 'x.jpg' }))
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    // Every strip measures 100px: room for 2 covers (32px + 3px gap).
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.dataset?.testid === 'group-albums' ? 100 : 0 } })
    try {
      renderView({ tab: 'artists', albums: [...albums, ...many] })
      const strip = within(screen.getByTestId('artist-row-Basalt')).getByTestId('group-albums')
      expect(strip.children).toHaveLength(2)
      expect(within(strip).getByTestId('group-albums-more')).toHaveTextContent('+5')
    } finally {
      if (desc) Object.defineProperty(HTMLElement.prototype, 'clientWidth', desc)
    }
  })

  it('ends a label\'s artist strip with a +N tile when the pictures run out of room', () => {
    const many = Array.from({ length: 4 }, (_, i) => ({ ...albums[1], service_id: `g${i}`, name: `Gravel ${i}`, artists: [`Artist ${i}`] }))
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    // Every strip measures 100px: room for 2 pictures (32px + 3px gap).
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.dataset?.testid === 'group-albums' ? 100 : 0 } })
    try {
      renderView({ tab: 'labels', albums: [...albums, ...many] })
      const strip = within(screen.getByTestId('label-row-Gravel Pit Records')).getByTestId('group-albums')
      expect(strip.children).toHaveLength(2)
      expect(within(strip).getByTestId('group-albums-more')).toHaveTextContent('+4')
      expect(strip).toHaveAttribute('aria-label', '5 artists, 5 albums')
    } finally {
      if (desc) Object.defineProperty(HTMLElement.prototype, 'clientWidth', desc)
    }
  })

  it('shows a label\'s artists as small pictures, with no names under the label', () => {
    renderView({ tab: 'labels' })
    expect(screen.getByTestId('label-row-Blue Lantern')).not.toHaveTextContent('Kwame Asante')
    const strip = within(screen.getByTestId('label-row-Blue Lantern')).getByTestId('group-albums')
    expect(strip).toHaveAttribute('aria-label', '1 artist, 1 album')
    expect(strip).toHaveAttribute('title', 'Kwame Asante')
  })

  it('shows a label\'s logo as its row picture when there is one', () => {
    renderView({ tab: 'labels', labelLogos: { 'blue lantern': { url: 'https://l/bl.png', dark: false }, 'gravel pit': null } })
    const logo = within(screen.getByTestId('label-row-Blue Lantern')).getByTestId('label-logo')
    expect(logo.querySelector('img')).toHaveAttribute('src', 'https://l/bl.png')
    expect(logo).toHaveAttribute('data-tone', 'light')
    expect(within(screen.getByTestId('label-row-Gravel Pit Records')).queryByTestId('label-logo')).not.toBeInTheDocument()
  })

  it('shows a blank tile, not a cover, for a label whose logo is not known yet (#425)', () => {
    renderView({ tab: 'labels', labelLogos: { 'gravel pit': null } })
    const pending = within(screen.getByTestId('label-row-Blue Lantern')).getByTestId('label-logo-pending')
    expect(pending.querySelector('img')).toBeNull()
    // A label known to have no logo keeps its cover.
    const gravel = screen.getByTestId('label-row-Gravel Pit Records')
    expect(within(gravel).queryByTestId('label-logo-pending')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
    expect(within(screen.getByTestId('label-tile-Blue Lantern')).getByTestId('label-logo-pending')).toBeInTheDocument()
  })

  it('puts a white logo on a dark tile, in the grid too', () => {
    renderView({ tab: 'labels', labelLogos: { 'blue lantern': { url: 'https://l/w.png', dark: true } } })
    fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
    const logo = within(screen.getByTestId('label-tile-Blue Lantern')).getByTestId('label-logo')
    expect(logo).toHaveAttribute('data-tone', 'dark')
    expect(logo.querySelector('img')).toHaveAttribute('src', 'https://l/w.png')
  })

  it('opens an artist or a label from its row', () => {
    const h = renderView({ tab: 'labels' })
    expect(screen.getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('radio', { name: 'Name' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('label-row-Blue Lantern'))
    expect(h.onOpenLabel).toHaveBeenCalledWith(expect.objectContaining({ name: 'Blue Lantern', kind: 'label' }))
    expect(screen.getByTestId('library-group-all')).toHaveTextContent('3 labels')
    const names = screen.getAllByTestId(/^label-row-/).map(r => r.dataset.testid)
    expect(names.indexOf('label-row-Blue Lantern')).toBeLessThan(names.indexOf('label-row-Gravel Pit Records'))
  })

  it('switches tabs through onTabChange', () => {
    const h = renderView()
    fireEvent.click(screen.getByRole('tab', { name: 'Artists' }))
    expect(h.onTabChange).toHaveBeenCalledWith('artists')
  })

  it('on the phone, swiping the list left or right switches tabs (#326)', async () => {
    setMobile(true)
    const h = renderView({ tab: 'artists' })
    swipeToPage(screen.getAllByTestId(/^artist-row-/)[0], 2)
    await waitFor(() => expect(h.onTabChange).toHaveBeenCalledWith('labels'))
    swipeToPage(screen.getAllByTestId(/^artist-row-/)[0], 0)
    await waitFor(() => expect(h.onTabChange).toHaveBeenCalledWith('albums'))
  })

  it('switches to a grid of covers', () => {
    renderView()
    fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
    expect(screen.getByTestId('library-tile-a1')).toBeInTheDocument()
    expect(screen.queryByTestId('library-row-a1')).not.toBeInTheDocument()
    expect(localStorage.getItem('library_view_mode')).toBe('grid')
  })

  it('shows the rotation symbol over the top right of a tile\'s cover, and it opens the menu (#312)', () => {
    const h = renderView({ rotationMap: { a1: 'high' }, onSetRotation: vi.fn() })
    fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
    const badge = within(screen.getByTestId('library-tile-a1')).getByRole('button', { name: 'Rotation: High' })
    expect(badge.querySelector('[data-rotation-symbol="high"]')).not.toBeNull()
    expect(badge.className).toMatch(/top-1/)
    expect(badge.className).toMatch(/right-1/)
    // Nothing over the cover of an album with no rotation.
    expect(within(screen.getByTestId('library-tile-a2')).queryByRole('button', { name: /^Rotation/ })).not.toBeInTheDocument()
    fireEvent.click(badge)
    expect(h.onOpenAlbum).not.toHaveBeenCalled()
    expect(screen.getByRole('menu', { name: 'Rotation' })).toBeInTheDocument()
  })

  describe('long press on a tile (#348)', () => {
    afterEach(() => { vi.useRealTimers() })

    it('asks for the album menu instead of opening the album', () => {
      const onAlbumMenu = vi.fn()
      const h = renderView({ onAlbumMenu })
      fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
      const tile = screen.getByTestId('library-tile-a1')
      vi.useFakeTimers()
      fireEvent.pointerDown(tile, { pointerType: 'touch', button: 0, clientX: 20, clientY: 20 })
      act(() => { vi.advanceTimersByTime(600) })
      fireEvent.pointerUp(tile)
      fireEvent.click(tile)
      expect(onAlbumMenu).toHaveBeenCalledWith(albums[0], tile)
      expect(h.onOpenAlbum).not.toHaveBeenCalled()
    })

    it('a normal tap still opens the album', () => {
      const onAlbumMenu = vi.fn()
      const h = renderView({ onAlbumMenu })
      fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
      const tile = screen.getByTestId('library-tile-a1')
      fireEvent.pointerDown(tile, { pointerType: 'touch', button: 0 })
      fireEvent.pointerUp(tile)
      fireEvent.click(tile)
      expect(h.onOpenAlbum).toHaveBeenCalledWith('a1', albums[0])
      expect(onAlbumMenu).not.toHaveBeenCalled()
    })

    it('right click opens it on desktop', () => {
      const onAlbumMenu = vi.fn()
      renderView({ onAlbumMenu })
      fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
      fireEvent.contextMenu(screen.getByTestId('library-tile-a2'))
      expect(onAlbumMenu).toHaveBeenCalledWith(albums[1], screen.getByTestId('library-tile-a2'))
    })

    it('right click on a list row opens it too, growing from the row cover', () => {
      const onAlbumMenu = vi.fn()
      const h = renderView({ onAlbumMenu })
      const row = screen.getByTestId('library-row-a2')
      fireEvent.contextMenu(row)
      expect(onAlbumMenu).toHaveBeenCalledWith(albums[1], row)
      expect(h.onOpenAlbum).not.toHaveBeenCalled()
      expect(row.querySelector('[data-tile-cover]')).not.toBeNull()
    })
  })

  it('has no multi-select', () => {
    renderView()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByText(/selected/i)).not.toBeInTheDocument()
  })

  it('has a search box at the end of the tab row (#281)', () => {
    const onSearchChange = vi.fn()
    renderView({ search: 'qu', onSearchChange })
    const box = screen.getByRole('textbox', { name: 'Search…' })
    expect(box).toHaveValue('qu')
    fireEvent.change(box, { target: { value: 'quarry' } })
    expect(onSearchChange).toHaveBeenCalledWith('quarry')
  })

  it('search matches names only: albums by title, artists by name, labels by name', () => {
    renderView({ tab: 'albums', search: 'gravel' })
    expect(screen.queryAllByTestId(/^library-row-/)).toHaveLength(0)
  })

  it('Albums search matches the album title, not the artist (#486)', () => {
    renderView({ tab: 'albums', search: 'basalt' })
    expect(screen.queryAllByTestId(/^library-row-/)).toHaveLength(0)
    cleanupAndRender({ tab: 'albums', search: 'quar' })
    expect(rowNames()).toEqual(['a2'])
  })

  it('Artists search matches the artist name, not their album titles', () => {
    renderView({ tab: 'artists', search: 'quarry' })
    expect(screen.queryByText('Basalt')).toBeNull()
  })

  it('Labels search matches the label name, not its artists or albums', () => {
    renderView({ tab: 'labels', search: 'kwame' })
    expect(screen.queryByText('Blue Lantern')).toBeNull()
    cleanupAndRender({ tab: 'labels', search: 'lantern' })
    expect(screen.getByText('Blue Lantern')).toBeInTheDocument()
  })

  it('applies the search text', () => {
    renderView({ search: 'quar' })
    expect(rowNames()).toEqual(['a2'])
  })

  it('shows an empty message for a tag with no albums', () => {
    renderView({ albumCollectionMap: {} })
    fireEvent.click(within(screen.getByRole('tree', { name: 'Tags' })).getByText('Everything I love'))
    expect(screen.getByText('No albums with this tag yet.')).toBeInTheDocument()
  })
})

describe('LibraryView (phone)', () => {
  beforeEach(() => setMobile(true))

  it('pressing the tag or rotation button in a row lights the button, not the whole row (#472)', () => {
    renderView({ rotationMap: { a1: 'core' }, onSetRotation: vi.fn() })
    const row = screen.getByTestId('library-row-a1')
    // The row's pressed colour is skipped while one of its buttons is the one pressed.
    expect(row.className).not.toMatch(/(^|\s)active:bg-selected/)
    expect(row.className).toContain('[&:active:not(:has(button:active))]:bg-selected')
    for (const name of [/^Rotation:/, /tags?$/]) {
      // The icon itself flashes (amber, a little smaller); no box behind it.
      const cls = within(row).getByRole('button', { name }).className
      expect(cls).toContain('active:scale-90')
      expect(cls).not.toMatch(/active:bg-(?!transparent)/)
    }
  })

  it('shows full-width tabs, then the filter button and Organize by in one row, no sidebar', () => {
    renderView()
    expect(screen.queryByRole('tree')).not.toBeInTheDocument()
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Albums', 'Artists', 'Labels'])
    // With nothing picked, the buttons just say what they do.
    expect(screen.getByRole('button', { name: 'Filter: All albums' })).toHaveTextContent(/^Filter$/)
    expect(screen.getByRole('button', { name: /Organize by/ })).toHaveTextContent(/^Sort$/)
    fireEvent.click(screen.getByRole('button', { name: /Organize by/ }))
    fireEvent.click(screen.getByRole('radio', { name: /Artist/ }))
    expect(screen.getByRole('button', { name: /Organize by/ })).toHaveTextContent(/^Artist$/)
  })

  function SearchHarness(props) {
    const [search, setSearch] = useState('')
    return <LibraryView albums={albums} folders={folders} collections={collections} collectionFoldersMap={collectionFoldersMap} albumCollectionMap={albumCollectionMap} onTabChange={() => {}} {...props} search={search} onSearchChange={setSearch} />
  }

  it('turns the control row into a search bar, with no full-screen overlay (#292)', () => {
    render(<SearchHarness tab="albums" />)
    expect(screen.queryByRole('textbox', { name: 'Search…' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    const box = screen.getByRole('textbox', { name: 'Search…' })
    expect(box).toHaveFocus()
    // The bar takes over the row (only the filter icon stays); tabs and list stay on screen.
    expect(screen.queryByRole('button', { name: /Organize by/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('tab')).toHaveLength(3)
    expect(document.querySelector('.fixed')).toBeNull()
  })

  it('filters the albums in place as you type, and Cancel restores the row (#292)', () => {
    render(<SearchHarness tab="albums" />)
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Search…' }), { target: { value: 'quar' } })
    expect(rowNames()).toEqual(['a2'])
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('textbox', { name: 'Search…' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filter: All albums' })).toBeInTheDocument()
    expect(rowNames().sort()).toEqual(['a1', 'a2', 'a3'])
  })

  it('Escape closes the search bar and clears it (#292)', () => {
    render(<SearchHarness tab="albums" />)
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    const box = screen.getByRole('textbox', { name: 'Search…' })
    fireEvent.change(box, { target: { value: 'quar' } })
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: 'Search…' })).not.toBeInTheDocument()
    expect(rowNames().sort()).toEqual(['a1', 'a2', 'a3'])
  })

  it('filters the Artists tab in place too (#292)', () => {
    render(<SearchHarness tab="artists" />)
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Search…' }), { target: { value: 'basalt' } })
    expect(screen.getByText('Basalt')).toBeInTheDocument()
    expect(screen.queryByText('Yusuf Demir')).not.toBeInTheDocument()
  })

  it('keeps the filter icon in the search bar, showing an active filter and opening the Filter sheet (#292)', () => {
    render(<SearchHarness tab="albums" filter={{ kind: 'tag', id: 't-love' }} onFilterChange={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    const btn = screen.getByRole('button', { name: 'Filter: Everything I love' })
    expect(btn.className).toContain('text-accent')
    fireEvent.change(screen.getByRole('textbox', { name: 'Search…' }), { target: { value: 'quar' } })
    expect(rowNames()).toEqual(['a2'])
    fireEvent.click(btn)
    expect(screen.getByRole('dialog', { name: 'Filter' })).toBeInTheDocument()
  })

  it('shows the filter icon dimmed in the search bar when no filter is set (#292)', () => {
    render(<SearchHarness tab="albums" />)
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(screen.getByRole('button', { name: 'Filter: All albums' }).className).not.toContain('text-accent')
  })

  it('scrolling the results closes the keyboard and keeps the search (#471)', () => {
    render(<SearchHarness tab="albums" />)
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    const box = screen.getByRole('textbox', { name: 'Search…' })
    fireEvent.change(box, { target: { value: 'quar' } })
    expect(box).toHaveFocus()
    fireEvent.touchMove(screen.getByTestId('library-row-a2'))
    expect(box).not.toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Search…' })).toHaveValue('quar')
    expect(rowNames()).toEqual(['a2'])
    // Tapping the field brings the keyboard back.
    box.focus()
    fireEvent.touchMove(box)
    expect(box).toHaveFocus()
  })

  it('keeps the bar open when it comes back with search text (#292)', () => {
    renderView({ search: 'quar', onSearchChange: vi.fn() })
    expect(screen.getByRole('textbox', { name: 'Search…' })).toHaveValue('quar')
    expect(rowNames()).toEqual(['a2'])
  })

  it('picks a tag in the Filter sheet, which stays open with a live count; its button closes it (#439)', async () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Filter: All albums' }))
    const sheet = screen.getByRole('dialog', { name: 'Filter' })
    expect(within(sheet).getByRole('button', { name: 'Show 3 albums' })).toBeInTheDocument()
    fireEvent.click(within(sheet).getByText('Everything I love'))
    expect(screen.getByRole('dialog', { name: 'Filter' })).toBeInTheDocument()
    expect(rowNames()).toEqual(['a1', 'a2'])
    expect(within(sheet).getByRole('listitem')).toHaveTextContent('Everything I love')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show 2 albums' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Filter: Everything I love' })).toBeInTheDocument()
  })

  it('has Tags, Rotation, Genres and Decades tabs in the sheet, and a swipe moves between them (#439)', async () => {
    renderView({ rotationMap: { a2: 'high' } })
    fireEvent.click(screen.getByRole('button', { name: 'Filter: All albums' }))
    const sheet = screen.getByRole('dialog', { name: 'Filter' })
    const tabs = within(within(sheet).getByRole('tablist', { name: 'Filter by' })).getAllByRole('tab')
    expect(tabs.map(t => t.textContent)).toEqual(['Tags', 'Rotation', 'Genres', 'Decades'])
    swipeToPage(within(sheet).getByRole('tree', { name: 'Tags' }), 2)
    await waitFor(() => expect(within(sheet).getByRole('tab', { name: 'Genres' })).toHaveAttribute('aria-selected', 'true'))
  })

  it('puts New and Edit beside the sheet title, only on the Tags tab (#439)', () => {
    renderView({ onTreeDrop: () => {} })
    fireEvent.click(screen.getByRole('button', { name: 'Filter: All albums' }))
    const header = within(screen.getByRole('dialog', { name: 'Filter' })).getByTestId('sheet-drag-area')
    expect(within(header).getByRole('button', { name: 'Add tag or folder' })).toBeInTheDocument()
    expect(within(header).getByRole('button', { name: 'Edit tags' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Decades' }))
    expect(screen.queryByRole('button', { name: 'Edit tags' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add tag or folder' })).toBeNull()
  })

  it('stacks a folder and a decade in the sheet; Clear drops both (#439)', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'Filter: All albums' }))
    const sheet = screen.getByRole('dialog', { name: 'Filter' })
    fireEvent.click(within(sheet).getByText('Moods'))
    expect(within(sheet).getByText('Calm')).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole('tab', { name: 'Decades' }))
    fireEvent.click(within(within(sheet).getByRole('group', { name: 'Decades' })).getByRole('button', { name: '2010s' }))
    // More than one pick: the button gives the count.
    expect(screen.getByRole('button', { name: 'Filter: 2 filters' })).toBeInTheDocument()
    // Each tab that filters shows how many picks it holds.
    expect(within(sheet).getByRole('tab', { name: 'Tags (1)' })).toBeInTheDocument()
    expect(within(sheet).getByRole('tab', { name: 'Decades (1)' })).toBeInTheDocument()
    // Each pill has its kind's icon.
    expect(within(sheet).getByRole('button', { name: 'Remove Moods' }).querySelector('[data-pick-icon="folder"]')).not.toBeNull()
    expect(within(sheet).getByRole('button', { name: 'Remove 2010s' }).querySelector('[data-pick-icon="decade"]')).not.toBeNull()
    expect(rowNames()).toEqual(['a1'])
    fireEvent.click(within(sheet).getByRole('button', { name: 'Clear filters' }))
    expect(rowNames()).toEqual(['a3', 'a1', 'a2'])
  })

  it('sets rotation from a sheet opened on the row\'s Rotation cell (#312)', async () => {
    const onSetRotation = vi.fn()
    renderView({ rotationMap: { a2: 'high' }, onSetRotation })
    const cell = within(screen.getByTestId('library-row-a2')).getByRole('button', { name: 'Rotation: High' })
    expect(cell.querySelector('[data-rotation-symbol="high"]')).not.toBeNull()
    fireEvent.click(cell)
    const sheet = screen.getByRole('dialog', { name: 'Rotation' })
    expect(within(sheet).getByTestId('sheet-subject')).toHaveTextContent(albums[1].name)
    expect(within(sheet).getByRole('menuitemradio', { name: 'High' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(sheet).getByRole('menuitemradio', { name: 'Low' }))
    expect(onSetRotation).toHaveBeenCalledWith('a2', 'low')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('filters by rotation from the Filter sheet (#312)', async () => {
    renderView({ rotationMap: { a2: 'high' } })
    fireEvent.click(screen.getByRole('button', { name: 'Filter: All albums' }))
    const sheet = screen.getByRole('dialog', { name: 'Filter' })
    fireEvent.click(within(sheet).getByRole('tab', { name: 'Rotation' }))
    fireEvent.click(within(within(sheet).getByRole('group', { name: 'Rotation' })).getByRole('button', { name: 'High' }))
    expect(screen.getByRole('button', { name: 'Filter: High' })).toBeInTheDocument()
    expect(rowNames()).toEqual(['a2'])
  })

  it('picks a mode from the Organize by sheet', async () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: /Organize by/ }))
    const sheet = screen.getByRole('dialog', { name: 'Organize by' })
    expect(within(sheet).getByText('Newest added first')).toBeInTheDocument()
    fireEvent.click(within(sheet).getByText('Added'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Organize by/ })).toHaveTextContent('Added')
    expect(screen.queryAllByTestId(/^library-group-/)).toHaveLength(0)
    expect(rowNames().sort()).toEqual(['a1', 'a2', 'a3'])
  })

  it('shows no column bar when organized by None', () => {
    renderView()
    expect(screen.queryAllByTestId(/^library-group-/)).toHaveLength(0)
  })
})

describe('LibraryView — search: your library, then more (#397)', () => {
  const spotify = over => ({
    name: 'Spotify',
    albums: vi.fn(async () => [
      { service_id: 'sp-q', name: 'Quarry', artists: [{ name: 'Basalt' }], album_type: 'album', release_date: '2013', image_url: null },
      { service_id: 'sp-new', name: 'Quarry Live', artists: [{ name: 'Basalt' }], label: 'Gravel Pit Records', album_type: 'album', release_date: '2016', image_url: null },
    ]),
    artists: vi.fn(async () => [{ id: 'B0', name: 'Basalt', image_url: null }, { id: 'B1', name: 'Basalt Choir', image_url: null }]),
    labels: null,
    ...over,
  })
  const musicbrainz = over => spotify({
    name: null,
    labels: vi.fn(async () => [{ id: 'mb:g', name: 'Gravel Pit Records' }, { id: 'mb:h', name: 'Gravel Hill' }]),
    ...over,
  })

  async function renderWithCatalog({ mobile = false, tab = 'albums', more = spotify(), onOpenArtist = vi.fn(), onOpenLabel = vi.fn(), list = albums } = {}) {
    setMobile(mobile)
    const { CatalogProvider } = await import('../catalog/CatalogContext')
    const { libraryIndex } = await import('../../lib/catalog')
    const ctx = { catalog: {}, more, index: libraryIndex(list), savingIds: new Set(), libraryArtists: new Set(list.flatMap(a => a.artists)), onSave: vi.fn(), onOpenAlbum: vi.fn(), onOpenArtist, onOpenLabel }
    function Harness() {
      const [text, setText] = useState('')
      return (
        <CatalogProvider value={ctx}>
          <LibraryView tab={tab} albums={list} folders={folders} collections={collections} collectionFoldersMap={collectionFoldersMap} albumCollectionMap={albumCollectionMap} search={text} onSearchChange={setText} onTabChange={() => {}} />
        </CatalogProvider>
      )
    }
    render(<Harness />)
    return { more, ctx }
  }
  const type = text => {
    const box = screen.queryByPlaceholderText('Search…') ?? (fireEvent.click(screen.getByRole('button', { name: 'Search' })), screen.getByPlaceholderText('Search…'))
    fireEvent.change(box, { target: { value: text } })
  }

  it('Albums: your matching albums, then more albums on the service, without the ones you have; no switch', async () => {
    const { more } = await renderWithCatalog()
    type('quar')
    expect(screen.queryByRole('radiogroup', { name: 'Search in' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Your library' })).toBeInTheDocument()
    expect(rowNames()).toEqual(['a2'])
    expect(screen.getByRole('heading', { name: 'More on Spotify' })).toBeInTheDocument()
    expect(await screen.findByTestId('spotify-album-sp-new', {}, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.queryByTestId('spotify-album-sp-q')).toBeNull()
    expect(more.albums).toHaveBeenCalledWith('quar')
    expect(more.artists).not.toHaveBeenCalled()
  })

  it('more albums follow the view: rows in list view, tiles in grid view', async () => {
    await renderWithCatalog()
    type('quar')
    const row = await screen.findByTestId('spotify-album-sp-new', {}, { timeout: 2000 })
    expect(screen.getByTestId('search-more-results')).toHaveAttribute('data-view', 'list')
    expect(within(row).getByRole('button', { name: 'Add Quarry Live to library' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
    expect(screen.getByTestId('search-more-results')).toHaveAttribute('data-view', 'grid')
    expect(screen.getByTestId('spotify-album-sp-new')).toBeInTheDocument()
  })

  it('while more albums load, the placeholder follows the view too', async () => {
    await renderWithCatalog({ more: spotify({ albums: vi.fn(() => new Promise(() => {})) }) })
    type('quar')
    const loading = await screen.findByTestId('search-more-loading', {}, { timeout: 2000 })
    expect(loading).toHaveAttribute('data-view', 'list')
    fireEvent.click(screen.getByRole('radio', { name: 'Grid view' }))
    expect(screen.getByTestId('search-more-loading')).toHaveAttribute('data-view', 'grid')
  })

  it('on a phone, More tiles and their placeholder use the library grid: three across (#487)', async () => {
    localStorage.setItem('library_view_mode', 'grid')
    let answer
    await renderWithCatalog({ mobile: true, more: spotify({ albums: vi.fn(() => new Promise(r => { answer = r })) }) })
    type('quar')
    const loading = await screen.findByTestId('search-more-loading', {}, { timeout: 2000 })
    const threeAcross = 'repeat(3, minmax(0, 1fr))'
    expect(loading.querySelector('[role="status"]').style.gridTemplateColumns).toBe(threeAcross)
    await waitFor(() => expect(answer).toBeTypeOf('function'))
    await act(async () => { answer([{ service_id: 'sp-new', name: 'Quarry Live', artists: [{ name: 'Basalt' }], album_type: 'album', release_date: '2016', image_url: null }]) })
    const tile = await screen.findByTestId('spotify-album-sp-new')
    expect(tile.parentElement.style.gridTemplateColumns).toBe(threeAcross)
  })

  it('on a phone, More artist tiles are three across too (#487)', async () => {
    localStorage.setItem('library_view_mode', 'grid')
    await renderWithCatalog({ mobile: true, tab: 'artists' })
    type('basalt')
    const choir = await screen.findByText('Basalt Choir', {}, { timeout: 2000 })
    expect(choir.closest('ul').style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))')
  })

  it('on a phone, swiping between tabs keeps each tab\u2019s More results in place and never searches again (#491)', async () => {
    setMobile(true)
    const more = spotify()
    const { CatalogProvider } = await import('../catalog/CatalogContext')
    const { libraryIndex } = await import('../../lib/catalog')
    const ctx = { catalog: {}, more, index: libraryIndex(albums), savingIds: new Set(), libraryArtists: new Set(albums.flatMap(a => a.artists)), onSave: vi.fn(), onOpenAlbum: vi.fn(), onOpenArtist: vi.fn(), onOpenLabel: vi.fn() }
    function Harness() {
      const [text, setText] = useState('')
      const [tab, setTab] = useState('albums')
      return (
        <CatalogProvider value={ctx}>
          <LibraryView tab={tab} albums={albums} folders={folders} collections={collections} collectionFoldersMap={collectionFoldersMap} albumCollectionMap={albumCollectionMap} search={text} onSearchChange={setText} onTabChange={setTab} />
        </CatalogProvider>
      )
    }
    render(<Harness />)
    const pane = id => document.querySelector(`[data-tab="${id}"]`)
    type('quar')
    await waitFor(() => expect(within(pane('albums')).getByTestId('spotify-album-sp-new')).toBeInTheDocument(), { timeout: 2000 })
    fireEvent.click(screen.getByRole('tab', { name: 'Artists' }))
    await waitFor(() => expect(more.artists).toHaveBeenCalledTimes(1), { timeout: 2000 })
    // While Artists is open, the Albums page beside it still shows its results.
    expect(within(pane('albums')).getByTestId('spotify-album-sp-new')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Albums' }))
    expect(within(pane('albums')).queryByTestId('search-more-loading')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Artists' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Albums' }))
    await act(async () => { await new Promise(r => setTimeout(r, 500)) })
    expect(more.albums).toHaveBeenCalledTimes(1)
    expect(more.artists).toHaveBeenCalledTimes(1)
  })

  it('more album rows read like library rows: artist · label under the name, year on the right', async () => {
    await renderWithCatalog()
    type('quar')
    const row = await screen.findByTestId('spotify-album-sp-new', {}, { timeout: 2000 })
    expect(within(row).getByText('Basalt · Gravel Pit Records')).toBeInTheDocument()
    expect(within(row).getByTestId('album-year')).toHaveTextContent('2016')
  })

  it('more artists follow the view too', async () => {
    localStorage.setItem('library_view_mode', 'grid')
    await renderWithCatalog({ tab: 'artists' })
    type('basalt')
    await screen.findByText('Basalt Choir', {}, { timeout: 2000 })
    expect(screen.getByTestId('search-more-results')).toHaveAttribute('data-view', 'grid')
  })

  it('Artists: only artists, yours first, then more on the service', async () => {
    const onOpenArtist = vi.fn()
    await renderWithCatalog({ tab: 'artists', onOpenArtist })
    type('basalt')
    expect(screen.getByRole('heading', { name: 'Your library' })).toBeInTheDocument()
    const choir = await screen.findByText('Basalt Choir', {}, { timeout: 2000 })
    // Basalt is in the library, so it is listed once, under Your library.
    expect(screen.getAllByText('Basalt')).toHaveLength(1)
    fireEvent.click(choir)
    expect(onOpenArtist).toHaveBeenCalledWith({ id: 'B1', name: 'Basalt Choir' })
    expect(screen.queryByTestId(/^spotify-album-/)).toBeNull()
  })

  it('More on the service keeps only titles or names that hold the search text (#486)', async () => {
    const albumsMore = spotify({
      albums: vi.fn(async () => [
        { service_id: 'sp-artist', name: 'Returning', artists: [{ name: 'Brandi Carlile' }], album_type: 'album', release_date: '2021', image_url: null },
        { service_id: 'sp-title', name: 'Brand New Day', artists: [{ name: 'Sting' }], album_type: 'album', release_date: '1999', image_url: null },
      ]),
    })
    await renderWithCatalog({ more: albumsMore })
    type('brand')
    expect(await screen.findByTestId('spotify-album-sp-title', {}, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.queryByTestId('spotify-album-sp-artist')).toBeNull()
  })

  it('More artists keeps only artist names that hold the search text (#486)', async () => {
    const more = spotify({ artists: vi.fn(async () => [{ id: 'X', name: 'Somebody Else', image_url: null }, { id: 'B1', name: 'Basalt Choir', image_url: null }]) })
    await renderWithCatalog({ tab: 'artists', more })
    type('basalt c')
    expect(await screen.findByText('Basalt Choir', {}, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.queryByText('Somebody Else')).toBeNull()
  })

  it('Labels with Spotify: your labels, then a notice that Spotify has no label search (#483)', async () => {
    const { more } = await renderWithCatalog({ tab: 'labels' })
    type('gravel')
    expect(screen.getByRole('heading', { name: 'Your library' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'More on Spotify' })).toBeInTheDocument()
    const notice = screen.getByRole('note')
    expect(notice).toHaveTextContent('Label search is not supported by Spotify.')
    expect(notice.querySelector('svg')).not.toBeNull()
    expect(more.albums).not.toHaveBeenCalled()
  })

  it('Labels with no service: "More music" lists catalogue labels you don\'t have', async () => {
    const onOpenLabel = vi.fn()
    await renderWithCatalog({ tab: 'labels', more: musicbrainz(), onOpenLabel })
    type('gravel')
    expect(screen.getByRole('heading', { name: 'More music' })).toBeInTheDocument()
    fireEvent.click(await screen.findByText('Gravel Hill', {}, { timeout: 2000 }))
    expect(onOpenLabel).toHaveBeenCalledWith('Gravel Hill')
    expect(screen.getAllByText('Gravel Pit Records')).toHaveLength(1)
  })

  it('with nothing of yours matching, shows only the more section', async () => {
    await renderWithCatalog({ more: spotify({ albums: vi.fn(async () => []) }) })
    type('zzz')
    expect(screen.queryByRole('heading', { name: 'Your library' })).toBeNull()
    expect(screen.queryByText(/No albums match/)).toBeNull()
    expect(screen.getByRole('heading', { name: 'More on Spotify' })).toBeInTheDocument()
    expect(await screen.findByText('Nothing more for “zzz”.', {}, { timeout: 2000 })).toBeInTheDocument()
  })

  it('phone: the same list in the open tab, and only the open tab searches', async () => {
    const { more } = await renderWithCatalog({ mobile: true })
    type('quar')
    expect(screen.queryByRole('radiogroup', { name: 'Search in' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'More on Spotify' })).toBeInTheDocument()
    expect(await screen.findByTestId('spotify-album-sp-new', {}, { timeout: 2000 })).toBeInTheDocument()
    expect(more.artists).not.toHaveBeenCalled()
  })

  it('with nothing in the library (new account), a search shows only more music (#397)', async () => {
    await renderWithCatalog({ mobile: true, list: [] })
    type('quar')
    expect(screen.queryByRole('heading', { name: 'Your library' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'More on Spotify' })).toBeInTheDocument()
    expect(await screen.findByTestId('spotify-album-sp-q', {}, { timeout: 2000 })).toBeInTheDocument()
  })

  it('has no more section without the catalog', () => {
    renderView({ search: 'quar', onSearchChange: vi.fn() })
    expect(screen.queryByRole('heading', { name: /More/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Your library' })).toBeNull()
  })
})
