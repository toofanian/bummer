import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AlbumPage from './AlbumPage'
import { registerFullSize } from '../lib/albumArt'

const ALBUM = {
  service_id: 'alb1',
  name: 'OK Computer',
  artists: ['Radiohead'],
  image_url: 'https://example.com/cover.jpg',
  release_date: '1997-06-16',
  release_date_precision: 'day',
  label: 'Parlophone',
  album_type: 'album',
  total_tracks: 2,
  copyright: '(C) 1997 Parlophone',
  added_at: '2021-03-04T10:00:00Z',
}

const TRACKS = [
  { service_id: 't1', track_number: 1, name: 'Airbag', duration: '4:44', duration_ms: 284000 },
  { service_id: 't2', track_number: 2, name: 'Paranoid Android', duration: '6:23', duration_ms: 383000 },
]

function renderPage(props = {}) {
  const handlers = {
    onBack: vi.fn(),
    onPlay: vi.fn(),
    onPlayTrack: vi.fn(),
    onArtistClick: vi.fn(),
    onOpenCollection: vi.fn(),
  }
  render(
    <AlbumPage
      album={ALBUM}
      tracks={TRACKS}
      stats={{ play_count: 7, last_played_at: '2026-12-10T08:00:00+00:00' }}
      collections={[{ id: 'c1', name: 'Rainy days' }]}
      {...handlers}
      {...props}
    />
  )
  return handlers
}

describe('AlbumPage', () => {
  it('copies the album link from a small button in the About section, not the top bar (#393)', async () => {
    const onCopyLink = vi.fn().mockResolvedValue(true)
    renderPage({ onCopyLink })
    expect(within(screen.getByTestId('page-bar')).queryByRole('button', { name: 'Copy link' })).toBeNull()
    const about = screen.getByRole('heading', { name: 'About' }).parentElement
    const button = within(about).getByRole('button', { name: 'Copy link' })
    await userEvent.click(button)
    expect(onCopyLink).toHaveBeenCalledWith(ALBUM)
    // The chain fills with amber once the copy worked.
    expect(await within(button).findByTestId('link-trace')).toBeInTheDocument()
  })

  it('shows no fill when the copy failed (#393)', async () => {
    const onCopyLink = vi.fn().mockResolvedValue(false)
    renderPage({ onCopyLink })
    const button = screen.getByRole('button', { name: 'Copy link' })
    await userEvent.click(button)
    expect(onCopyLink).toHaveBeenCalled()
    expect(within(button).queryByTestId('link-trace')).toBeNull()
  })

  it('has no Copy link button without a handler (#393)', () => {
    renderPage()
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
  })

  it('renders header with name and artists', () => {
    renderPage()
    expect(screen.getByTestId('album-page')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'OK Computer' })).toBeInTheDocument()
    expect(screen.getByText('Radiohead')).toBeInTheDocument()
  })

  it('accepts artists as {name, id} objects', () => {
    renderPage({ album: { ...ALBUM, artists: [{ name: 'Radiohead', id: 'r1' }] } })
    expect(screen.getByText('Radiohead')).toBeInTheDocument()
  })

  it('renders About rows when values exist', () => {
    renderPage()
    expect(screen.getByText('Jun 16, 1997')).toBeInTheDocument()
    expect(screen.getByText('Parlophone')).toBeInTheDocument()
    expect(screen.getByText('Album')).toBeInTheDocument()
    expect(screen.getByText('(C) 1997 Parlophone')).toBeInTheDocument()
  })

  it('formats release date to the given precision', () => {
    renderPage({ album: { ...ALBUM, release_date: '1997-06', release_date_precision: 'month' } })
    expect(screen.getByText('Jun 1997')).toBeInTheDocument()
  })

  it('section headings are plain, with no amber rule or tracked caps (#314)', () => {
    renderPage()
    const h = screen.getByRole('heading', { name: 'About' })
    expect(h.className).not.toMatch(/border-accent|uppercase|tracking-/)
  })

  it('hides About rows whose value is missing', () => {
    renderPage({
      album: { ...ALBUM, label: null, album_type: undefined, copyright: null, release_date: null },
    })
    expect(screen.queryByText('Label')).not.toBeInTheDocument()
    expect(screen.queryByText('Type')).not.toBeInTheDocument()
    expect(screen.queryByText('Released')).not.toBeInTheDocument()
    expect(screen.queryByTestId('album-copyright')).not.toBeInTheDocument()
  })

  it('shows track count and summed total length', () => {
    renderPage()
    // 284000 + 383000 ms = 11:07 → 11 min
    expect(screen.getByTestId('album-tracks-summary')).toHaveTextContent('2 tracks · 11 min')
  })

  it('shows track count alone while tracks are loading', () => {
    renderPage({ tracks: null })
    expect(screen.getByTestId('album-tracks-summary')).toHaveTextContent('2 tracks')
    expect(screen.getByTestId('tracks-loading')).toBeInTheDocument()
    expect(screen.queryByText(/loading/i)).toBeNull()
  })

  it('shows added date and play stats', () => {
    renderPage()
    expect(screen.getByText('Mar 4, 2021')).toBeInTheDocument()
    expect(screen.getByTestId('album-plays')).toHaveTextContent('7 · last Dec 10, 2026')
  })

  it('shows zero plays without a last-played date', () => {
    renderPage({ stats: { play_count: 0, last_played_at: null } })
    expect(screen.getByTestId('album-plays')).toHaveTextContent(/^0$/)
  })

  it('hides plays while stats are loading', () => {
    renderPage({ stats: null })
    expect(screen.queryByTestId('album-plays')).not.toBeInTheDocument()
  })

  it('shows only tag chips, no folders (#283); a tag chip opens it', async () => {
    const { onOpenCollection } = renderPage({ folders: [{ id: 'f1', name: 'Moods' }] })
    expect(screen.queryByText('Moods')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Rainy days' }))
    expect(onOpenCollection).toHaveBeenCalledWith('c1')
  })

  it('hides the Tags row when the album has no tags and tags cannot be added', () => {
    renderPage({ collections: [] })
    expect(screen.queryByText('Tags')).not.toBeInTheDocument()
  })

  it('labels the tag row Tags (#407)', () => {
    renderPage()
    expect(screen.getByText('Tags')).toBeInTheDocument()
    expect(screen.queryByText('In')).not.toBeInTheDocument()
  })

  it('an add button beside the tags opens the tag sheet for this album (#407)', async () => {
    const onEditTags = vi.fn()
    renderPage({ onEditTags })
    const add = screen.getByRole('button', { name: 'Add tags' })
    await userEvent.click(add)
    expect(onEditTags).toHaveBeenCalledWith(ALBUM, add)
  })

  it('shows the Tags row with only the add button when the album has no tags (#407)', async () => {
    const onEditTags = vi.fn()
    renderPage({ collections: [], onEditTags })
    expect(screen.getByText('Tags')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add tags' }))
    expect(onEditTags).toHaveBeenCalledTimes(1)
  })

  it('has no add button without onEditTags', () => {
    renderPage()
    expect(screen.queryByRole('button', { name: 'Add tags' })).not.toBeInTheDocument()
  })

  it('tapping a track plays it', async () => {
    const { onPlayTrack } = renderPage()
    await userEvent.click(screen.getByText('Paranoid Android'))
    expect(onPlayTrack).toHaveBeenCalledWith('spotify:track:t2', 'spotify:album:alb1')
  })

  it('keeps a tapped track highlighted while playback starts (#308)', async () => {
    renderPage({ playingTrack: { service_id: 't1', name: 'Airbag' } })
    await userEvent.click(screen.getByText('Paranoid Android'))
    // Spotify still reports the old track; the tapped one stays marked.
    expect(screen.getByText('Paranoid Android').closest('li')).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('Airbag').closest('li')).not.toHaveAttribute('aria-current')
  })

  it('presses a track in the now-playing colour, so the tap does not flicker (#308)', () => {
    renderPage()
    const row = screen.getByText('Airbag').closest('li')
    expect(row.className).toContain('active:bg-now-playing')
    expect(row.className).not.toContain('active:bg-selected')
  })

  it('drops the tapped highlight when playback fails', async () => {
    renderPage({ onPlayTrack: vi.fn().mockResolvedValue('play_failed') })
    await userEvent.click(screen.getByText('Paranoid Android'))
    expect(screen.getByText('Paranoid Android').closest('li')).not.toHaveAttribute('aria-current')
  })

  it('hands the highlight back to playback once it reports the tapped track', async () => {
    const { rerender } = render(
      <AlbumPage album={ALBUM} tracks={TRACKS} onPlayTrack={vi.fn().mockResolvedValue(null)} playingTrack={null} />
    )
    await userEvent.click(screen.getByText('Paranoid Android'))
    rerender(<AlbumPage album={ALBUM} tracks={TRACKS} onPlayTrack={vi.fn()} playingTrack={{ service_id: 't2', name: 'Paranoid Android' }} />)
    // Playback later moves on to the next track: follow it.
    rerender(<AlbumPage album={ALBUM} tracks={TRACKS} onPlayTrack={vi.fn()} playingTrack={{ service_id: 't1', name: 'Airbag' }} />)
    expect(screen.getByText('Airbag').closest('li')).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('Paranoid Android').closest('li')).not.toHaveAttribute('aria-current')
  })

  it('tapping an artist calls onArtistClick', async () => {
    const { onArtistClick } = renderPage()
    await userEvent.click(screen.getByText('Radiohead'))
    expect(onArtistClick).toHaveBeenCalledWith('Radiohead')
  })

  it('Play starts the whole album', async () => {
    const { onPlay } = renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(onPlay).toHaveBeenCalledWith('alb1')
  })

  it('Back returns to the previous screen', async () => {
    const { onBack } = renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('is a page, not a dialog', () => {
    renderPage()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('marks the playing track', () => {
    renderPage({ playingTrack: { name: 'Paranoid Android' } })
    expect(screen.getByText('Paranoid Android').closest('li')).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('Airbag').closest('li')).not.toHaveAttribute('aria-current')
  })

  it('marks a relinked playing track by its original id (#308)', () => {
    renderPage({ playingTrack: { service_id: 'other-release', linked_from_service_id: 't2', name: 'Paranoid Android (Remastered)' } })
    expect(screen.getByText('Paranoid Android').closest('li')).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('Airbag').closest('li')).not.toHaveAttribute('aria-current')
  })

  it('names the Back link after where you came from', async () => {
    const { onBack } = renderPage({ backLabel: 'Library' })
    const back = screen.getByRole('button', { name: 'Back' })
    expect(back).toHaveTextContent('Library')
    await userEvent.click(back)
    expect(onBack).toHaveBeenCalled()
  })

  it('shows the album name once, with no top bar', () => {
    renderPage()
    expect(screen.getAllByText('OK Computer')).toHaveLength(1)
    expect(screen.queryByTestId('album-page-bar')).not.toBeInTheDocument()
  })

  it('sets the album name at 22px, not the old 30px (#310)', () => {
    renderPage()
    const h = screen.getByRole('heading', { name: 'OK Computer' })
    expect(h).toHaveClass('text-[22px]')
    expect(h).not.toHaveClass('text-[30px]')
  })

  it('has a bar across the top with Back and "Album info"', () => {
    renderPage()
    const bar = screen.getByTestId('page-bar')
    expect(bar).toContainElement(screen.getByRole('button', { name: 'Back' }))
    expect(bar).toHaveTextContent('Album info')
    expect(screen.getByTestId('album-page-side')).not.toContainElement(screen.getByRole('button', { name: 'Back' }))
  })

  it('desktop: a sidebar holds art, title, Play and the details; tracks fill the right', () => {
    renderPage()
    const layout = screen.getByTestId('album-page-layout')
    expect(layout).toHaveClass('md:grid', 'md:grid-cols-[340px_minmax(0,1fr)]')
    const side = screen.getByTestId('album-page-side')
    expect(side).toHaveClass('md:col-start-1', 'md:overflow-y-auto', 'md:border-r')
    for (const el of [
      screen.getByRole('img', { name: 'OK Computer' }),
      screen.getByRole('heading', { name: 'OK Computer' }),
      screen.getByRole('button', { name: 'Play' }),
      screen.getByTestId('album-plays'),
    ]) expect(side).toContainElement(el)
    const tracks = screen.getByTestId('album-page-tracks')
    expect(tracks).toHaveClass('md:col-start-2', 'md:overflow-y-auto')
    expect(tracks).toContainElement(screen.getByText('Airbag'))
    expect(tracks.firstElementChild).toHaveClass('max-w-[760px]')
  })

  it('desktop art fills the sidebar width; phone art is a large centred cover', () => {
    renderPage()
    expect(screen.getByRole('img', { name: 'OK Computer' })).toHaveClass('w-56', 'mx-auto', 'md:w-full', 'md:aspect-square')
  })

  it('phone: header, then tracks, then About / Your library', () => {
    renderPage()
    // Below md the sidebar is display: contents, so its parts are ordered
    // around the tracks by their order classes.
    expect(screen.getByTestId('album-page-side')).toHaveClass('contents', 'md:block')
    expect(screen.getByTestId('album-page-header')).toHaveClass('order-1')
    expect(screen.getByTestId('album-page-tracks')).toHaveClass('order-2')
    expect(screen.getByTestId('album-page-details')).toHaveClass('order-3')
  })

  it('desktop: stops above the fixed playback bar, like the other views', () => {
    renderPage()
    // The page is absolutely positioned, so it ignores its parent's padding;
    // without its own, the end of each column hid under the player.
    expect(screen.getByTestId('album-page')).toHaveClass('md:pb-20')
  })
})

describe('AlbumPage — label link (#279)', () => {
  it('opens the label page when the label is tapped', async () => {
    const onLabelClick = vi.fn()
    renderPage({ onLabelClick })
    await userEvent.click(screen.getByRole('button', { name: 'Parlophone' }))
    expect(onLabelClick).toHaveBeenCalledWith('Parlophone')
  })

  it('links each label of an album released on several labels', async () => {
    const onLabelClick = vi.fn()
    renderPage({ onLabelClick, album: { ...ALBUM, label: 'Warp / Bleep' } })
    expect(screen.getByRole('button', { name: 'Warp' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Bleep' }))
    expect(onLabelClick).toHaveBeenCalledWith('Bleep')
  })

  it('links each artist of a multi-artist album', async () => {
    const onArtistClick = vi.fn()
    renderPage({ onArtistClick, album: { ...ALBUM, artists: ['Jay-Z', 'Kanye West'] } })
    await userEvent.click(screen.getByTestId('artist-link-Kanye West'))
    expect(onArtistClick).toHaveBeenCalledWith('Kanye West')
  })

  it('sets the rotation from a four-way switch in Your library (#312)', async () => {
    const onSetRotation = vi.fn()
    renderPage({ rotation: null, onSetRotation })
    const group = screen.getByRole('radiogroup', { name: 'Rotation' })
    const options = within(group).getAllByRole('radio')
    expect(options.map(o => o.textContent)).toEqual(['Core', 'High', 'Low', 'Niche'])
    expect(options.every(o => o.getAttribute('aria-checked') === 'false')).toBe(true)
    expect(options.map(o => o.querySelector('[data-rotation-symbol]')?.dataset.rotationSymbol))
      .toEqual(['core', 'high', 'low', 'situational'])
    await userEvent.click(within(group).getByRole('radio', { name: 'High' }))
    expect(onSetRotation).toHaveBeenCalledWith('alb1', 'high')
  })

  it('rotation switch fits the narrow desktop side column instead of running past it', () => {
    renderPage({ rotation: null, onSetRotation: vi.fn() })
    const group = screen.getByRole('radiogroup', { name: 'Rotation' })
    // Fills the row and shares it out evenly, rather than sizing to its text
    // (which ran past the 340px desktop column and cut off "Niche").
    expect(group).toHaveClass('flex', 'w-full', 'md:max-w-max')
    for (const option of within(group).getAllByRole('radio')) expect(option).toHaveClass('flex-1', 'min-w-0')
  })

  it('tapping the chosen rotation clears it (#312)', async () => {
    const onSetRotation = vi.fn()
    renderPage({ rotation: 'core', onSetRotation })
    const core = screen.getByRole('radio', { name: 'Core' })
    expect(core).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(core)
    expect(onSetRotation).toHaveBeenCalledWith('alb1', null)
  })

  it('phone: the rotation switch fills the row, with roomier segments (#498)', () => {
    renderPage({ rotation: null, onSetRotation: vi.fn() })
    const group = screen.getByRole('radiogroup', { name: 'Rotation' })
    expect(group).not.toHaveClass('max-w-max')
    for (const option of within(group).getAllByRole('radio')) expect(option).toHaveClass('min-h-9', 'md:min-h-7')
  })

  it('hides the rotation switch when it cannot be set', () => {
    renderPage()
    expect(screen.queryByRole('radiogroup', { name: 'Rotation' })).not.toBeInTheDocument()
  })
})

describe('AlbumPage header cover', () => {
  it('uses the full-size cover, not a list-sized one (fuzzy art)', () => {
    const HASH = '6c0b5c8b0d6f1b3f4e1b5a1a2a3a4a5a6a7a8a9a'
    render(<AlbumPage album={{ ...ALBUM, image_url: `https://i.scdn.co/image/ab67616d00001e02${HASH}` }} tracks={[]} onPlayTrack={vi.fn()} />)
    expect(screen.getByAltText(ALBUM.name)).toHaveAttribute('src', `https://i.scdn.co/image/ab67616d0000b273${HASH}`)
  })

  it('uses the full-size art for a downscaled demo cover', () => {
    registerFullSize('blob:demo/header', 'data:image/svg+xml;charset=utf-8,full')
    render(<AlbumPage album={{ ...ALBUM, image_url: 'blob:demo/header' }} tracks={[]} onPlayTrack={vi.fn()} />)
    expect(screen.getByAltText(ALBUM.name)).toHaveAttribute('src', 'data:image/svg+xml;charset=utf-8,full')
  })
})

describe('AlbumPage — pinned compact header (#406)', () => {
  // jsdom has no layout: place the big header and its Play button (by
  // default the last 44px of it) by hand, then scroll the pane.
  function scrollTo(top, headerBottom, playTop = headerBottom - 44) {
    const pane = screen.getByTestId('album-page-scroll')
    const header = screen.getByTestId('album-page-header')
    const play = within(header).getByRole('button', { name: 'Play' })
    pane.getBoundingClientRect = () => ({ top: 44, bottom: 852, left: 0, right: 393, width: 393, height: 808 })
    header.getBoundingClientRect = () => ({ top: headerBottom - 400, bottom: headerBottom, left: 0, right: 393, width: 393, height: 400 })
    play.getBoundingClientRect = () => ({ top: playTop, bottom: playTop + 44, left: 0, right: 393, width: 393, height: 44 })
    pane.scrollTop = top
    pane.dispatchEvent(new Event('scroll'))
  }

  it('is hidden while the big header is on screen', () => {
    renderPage()
    const compact = screen.getByTestId('album-compact-header')
    expect(compact).toHaveAttribute('aria-hidden', 'true')
    expect(compact).toHaveAttribute('inert')
  })

  it('pins a small cover, title, artist and Play once the header scrolls away', async () => {
    renderPage()
    const { act } = await import('react')
    act(() => scrollTo(420, 30))
    const compact = screen.getByTestId('album-compact-header')
    expect(compact).not.toHaveAttribute('aria-hidden')
    expect(compact).not.toHaveAttribute('inert')
    expect(within(compact).getByText('OK Computer')).toBeInTheDocument()
    expect(within(compact).getByText('Radiohead')).toBeInTheDocument()
    expect(compact.querySelector('img')).toHaveAttribute('src', expect.stringContaining('cover'))
  })

  it('its Play starts the whole album', async () => {
    const h = renderPage()
    const { act } = await import('react')
    act(() => scrollTo(420, 30))
    await userEvent.click(within(screen.getByTestId('album-compact-header')).getByRole('button', { name: 'Play' }))
    expect(h.onPlay).toHaveBeenCalledWith('alb1')
  })

  it('hides again when scrolled back up', async () => {
    renderPage()
    const { act } = await import('react')
    act(() => scrollTo(420, 30))
    act(() => scrollTo(100, 350))
    expect(screen.getByTestId('album-compact-header')).toHaveAttribute('aria-hidden', 'true')
  })

  it('appears as the big Play row starts crossing the top, not after the whole header', async () => {
    renderPage()
    const { act } = await import('react')
    act(() => scrollTo(300, 120, 60))
    expect(screen.getByTestId('album-compact-header')).toHaveAttribute('aria-hidden', 'true')
    act(() => scrollTo(316, 104, 44))
    expect(screen.getByTestId('album-compact-header')).not.toHaveAttribute('aria-hidden')
  })

  it('sits outside the scroll pane, so a bounce cannot drag it (#291)', () => {
    renderPage()
    const compact = screen.getByTestId('album-compact-header')
    expect(screen.getByTestId('album-page-scroll').contains(compact)).toBe(false)
  })

  it('phone: leaves room under Play for the strip, so it is in before track 1 reaches it', () => {
    renderPage()
    // 56px strip, appearing as Play's top edge reaches the top: a 32px gap
    // under the 44px button puts track 1 76px down, clear of it.
    expect(screen.getByTestId('album-compact-header')).toHaveClass('h-14')
    const tracks = screen.getByTestId('album-page-tracks')
    expect(tracks).toHaveClass('pt-8')
    expect(tracks).toHaveClass('md:pt-5')
  })

  it('is phone only: desktop keeps the cover and Play in the sidebar', () => {
    renderPage()
    expect(screen.getByTestId('album-compact-header').className).toMatch(/\bmd:hidden\b/)
  })
})

describe('AlbumPage — album not in the library (#365)', () => {
  it('offers Add to library and hides the library details', async () => {
    const onAddToLibrary = vi.fn()
    renderPage({ inLibrary: false, onAddToLibrary, album: { ...ALBUM, added_at: null }, stats: null, collections: [] })
    expect(screen.queryByText('Your library')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add to library' }))
    expect(onAddToLibrary).toHaveBeenCalledWith(expect.objectContaining({ service_id: 'alb1' }))
  })

  it('shows progress while adding', () => {
    renderPage({ inLibrary: false, onAddToLibrary: vi.fn(), adding: true })
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled()
  })

  it('has no Add button for a library album', () => {
    renderPage({ onAddToLibrary: vi.fn() })
    expect(screen.queryByRole('button', { name: 'Add to library' })).not.toBeInTheDocument()
  })

  describe('Remove from library (#397)', () => {
    it('asks once more in place, then removes', async () => {
      const onRemoveFromLibrary = vi.fn()
      renderPage({ onRemoveFromLibrary })
      await userEvent.click(screen.getByRole('button', { name: 'Remove from library' }))
      expect(onRemoveFromLibrary).not.toHaveBeenCalled()
      await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
      expect(onRemoveFromLibrary).toHaveBeenCalledWith(ALBUM)
    })

    it('is an outlined pill like Add to library; the confirm splits it into a red Remove and Keep', async () => {
      renderPage({ onRemoveFromLibrary: vi.fn() })
      const btn = screen.getByRole('button', { name: 'Remove from library' })
      expect(btn.className).toMatch(/rounded-full/)
      expect(btn.className).toMatch(/border-solid/)
      await userEvent.click(btn)
      expect(screen.getByRole('button', { name: 'Remove' }).className).toMatch(/bg-red-600/)
      expect(screen.getByRole('button', { name: 'Keep' }).className).toMatch(/rounded-full/)
    })

    it('Keep takes the question back', async () => {
      const onRemoveFromLibrary = vi.fn()
      renderPage({ onRemoveFromLibrary })
      await userEvent.click(screen.getByRole('button', { name: 'Remove from library' }))
      await userEvent.click(screen.getByRole('button', { name: 'Keep' }))
      expect(onRemoveFromLibrary).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Remove from library' })).toBeInTheDocument()
    })

    it('is not offered for an album that is not in the library, or without a handler', () => {
      renderPage({ onRemoveFromLibrary: vi.fn(), inLibrary: false, onAddToLibrary: vi.fn() })
      expect(screen.queryByRole('button', { name: 'Remove from library' })).toBeNull()
    })
  })
})

describe('AlbumPage — Open in links (#397)', () => {
  it('lists where the album can be heard, from MusicBrainz', () => {
    renderPage({ links: [
      { service: 'spotify', url: 'https://open.spotify.com/album/x' },
      { service: 'bandcamp', url: 'https://artist.bandcamp.com/album/y' },
    ] })
    const spotify = screen.getByRole('link', { name: 'Spotify' })
    expect(spotify).toHaveAttribute('href', 'https://open.spotify.com/album/x')
    expect(spotify).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('link', { name: 'Bandcamp' })).toHaveAttribute('href', 'https://artist.bandcamp.com/album/y')
    expect(screen.getByText('Open in')).toBeInTheDocument()
  })

  it('has no Open in row without links', () => {
    renderPage()
    expect(screen.queryByText('Open in')).toBeNull()
  })
})

describe('AlbumPage — curation marks beside Play (#472)', () => {
  function header() { return screen.getByTestId('album-page-header') }

  it('shows played, tagged and rotation circles next to Play, a check on each one done', () => {
    renderPage({ rotation: 'core', onSetRotation: vi.fn(), onEditTags: vi.fn() })
    const h = within(header())
    const played = h.getByRole('img', { name: '7 plays' })
    const tagged = h.getByRole('button', { name: '1 tag' })
    const rot = h.getByRole('button', { name: 'Rotation: Core' })
    for (const el of [played, tagged, rot]) {
      expect(el.dataset.on).toBe('true')
      expect(within(el).getByTestId('mark-check')).toBeInTheDocument()
    }
    expect(rot.querySelector('[data-rotation-symbol="core"]')).not.toBeNull()
  })

  it('orders the marks play, rotation, tag (#498)', () => {
    renderPage({ rotation: 'core', onSetRotation: vi.fn(), onEditTags: vi.fn() })
    expect([...header().querySelectorAll('[data-mark]')].map(m => m.dataset.mark)).toEqual(['played', 'rotation', 'tagged'])
  })

  it('leaves the check off what is not done', () => {
    renderPage({ stats: { play_count: 0 }, collections: [], rotation: null, onSetRotation: vi.fn(), onEditTags: vi.fn() })
    const h = within(header())
    for (const el of [h.getByRole('img', { name: 'Not played' }), h.getByRole('button', { name: 'No tags' }), h.getByRole('button', { name: 'No rotation' })]) {
      expect(el.dataset.on).toBe('false')
      expect(within(el).queryByTestId('mark-check')).toBeNull()
    }
  })

  it('counts plays from the listen count before the stats load', () => {
    renderPage({ stats: null, listenCount: 2 })
    expect(within(header()).getByRole('img', { name: '2 plays' })).toBeInTheDocument()
  })

  it('the tag circle opens the tag sheet', async () => {
    const onEditTags = vi.fn()
    renderPage({ onEditTags })
    const b = within(header()).getByRole('button', { name: '1 tag' })
    await userEvent.click(b)
    expect(onEditTags).toHaveBeenCalledWith(ALBUM, b)
  })

  it('the rotation circle opens the rotation picker and sets it', async () => {
    const onSetRotation = vi.fn()
    renderPage({ rotation: null, onSetRotation })
    await userEvent.click(within(header()).getByRole('button', { name: 'No rotation' }))
    const menu = screen.getByRole('menu', { name: 'Rotation' })
    await userEvent.click(within(menu).getByRole('menuitemradio', { name: /High/ }))
    expect(onSetRotation).toHaveBeenCalledWith('alb1', 'high')
  })

  it('tag and rotation circles are not buttons when they cannot be set', () => {
    renderPage({ rotation: null })
    const h = within(header())
    expect(h.queryByRole('button', { name: '1 tag' })).toBeNull()
    expect(h.getByRole('img', { name: '1 tag' })).toBeInTheDocument()
    expect(h.getByRole('img', { name: 'No rotation' })).toBeInTheDocument()
  })
})

describe('AlbumPage — no plus for tags (#472)', () => {
  it('the Your library add-tags button is a faint tag icon, not a plus', () => {
    renderPage({ onEditTags: vi.fn() })
    const add = screen.getByRole('button', { name: 'Add tags' })
    expect(add.querySelector('[data-placeholder="tag"]')).not.toBeNull()
  })
})

describe('AlbumPage — organized vs history (#498)', () => {
  const rowsOf = name => [...screen.getByRole('region', { name }).querySelectorAll('dt')].map(d => d.textContent)

  it('Your library holds rotation, tags, genre and decade, in that order', () => {
    renderPage({ onSetRotation: vi.fn(), genres: ['Art Rock', 'Alternative Rock'], decade: 1990 })
    expect(rowsOf('Your library')).toEqual(['Rotation', 'Tags', 'Genre', 'Decade'])
    expect(screen.getByTestId('album-genres')).toHaveTextContent('Art Rock, Alternative Rock')
    expect(screen.getByTestId('album-decade')).toHaveTextContent('1990s')
  })

  it('added and plays move to their own History section', () => {
    renderPage({ onSetRotation: vi.fn() })
    expect(rowsOf('History')).toEqual(['Added', 'Plays'])
    expect(rowsOf('Your library')).not.toContain('Added')
    expect(rowsOf('Your library')).not.toContain('Plays')
  })

  it('leaves out Genre and Decade when the album has none', () => {
    renderPage({ onSetRotation: vi.fn(), genres: [], decade: null })
    expect(rowsOf('Your library')).toEqual(['Rotation', 'Tags'])
  })

  it('an album outside the library has neither section', () => {
    renderPage({ inLibrary: false, onAddToLibrary: vi.fn() })
    expect(screen.queryByRole('region', { name: 'History' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Your library' })).toBeNull()
  })
})
