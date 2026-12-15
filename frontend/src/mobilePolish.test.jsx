// Mobile polish pass: tap targets, safe areas and touch-only affordances at
// phone widths. jsdom has no layout, so these tests pin the classes and
// styles that give each control its 44px touch area (Apple HIG minimum) and
// keep content clear of the notch and home indicator.
import { describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import { render, screen } from '@testing-library/react'
import MiniPlaybackBar from './components/MiniPlaybackBar'
import TabBar from './components/TabBar'
import MobileAlbumCard from './components/MobileAlbumCard'
import BulkAddBar from './components/BulkAddBar'
import DevicePicker from './components/DevicePicker'
import FullScreenNowPlaying from './components/FullScreenNowPlaying'
import FolderManagerPage from './components/FolderManagerPage'
import CollectionList from './components/CollectionList'
import BrowserHeader from './components/BrowserHeader'
import CollectionDetailHeader from './components/CollectionDetailHeader'
import CollectionPicker from './components/CollectionPicker'
import { ViewToggle } from './components/ViewToggle'
import ArtistsView from './components/ArtistsView'
import LabelsView from './components/LabelsView'
import GroupBrowseToolbar from './components/GroupBrowseToolbar'
import { useIsMobile } from './hooks/useIsMobile'

vi.mock('./hooks/useIsMobile', () => ({ useIsMobile: vi.fn().mockReturnValue(false) }))

const css = fs.readFileSync(path.resolve(import.meta.dirname, 'tailwind.css'), 'utf-8')

// A control is touch-sized when it is at least 44px itself (w-11/h-11,
// min-w-11/min-h-11) or carries .tap-target, which grows its hit area to 44px.
function isTouchSized(el) {
  const c = el.className
  if (/\btap-target\b/.test(c)) return true
  const w = /(^|\s)(w-11|min-w-11|size-11)(\s|$)/.test(c)
  const h = /(^|\s)(h-11|min-h-11|size-11)(\s|$)/.test(c)
  return w && h
}

const TRACK = { name: 'Atlas', artists: ['Juniper Wren'], album: 'untitled', progress_ms: 1000, duration_ms: 200000 }

describe('.tap-target utility', () => {
  it('is defined in tailwind.css and grows the hit area to 44px with a pseudo-element', () => {
    const rule = css.match(/\.tap-target::after\s*\{[^}]+\}/)?.[0] ?? ''
    expect(rule).toMatch(/content:\s*''/)
    expect(rule).toMatch(/position:\s*absolute/)
    expect(rule).toMatch(/44px/)
    expect(css).toMatch(/\.tap-target\s*\{[^}]*position:\s*relative/)
  })
})

describe('MiniPlaybackBar', () => {
  it('play/pause and device buttons are 44px', () => {
    render(
      <MiniPlaybackBar
        state={{ is_playing: true, track: TRACK, device: { type: 'Smartphone', name: 'Phone' } }}
        onPlayPause={() => {}}
        onExpand={() => {}}
        onOpenDevicePicker={() => {}}
      />
    )
    expect(isTouchSized(screen.getByRole('button', { name: 'Pause' }))).toBe(true)
    expect(isTouchSized(screen.getByRole('button', { name: 'Select playback device' }))).toBe(true)
  })
})

describe('TabBar', () => {
  it('keeps each tab label on one line so tabs stay the same height', () => {
    render(<TabBar tabs={[{ id: 'a', label: 'Albums (126)' }, { id: 'b', label: 'Labels (16)' }]} activeTab="a" onTabChange={() => {}} />)
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab.className).toMatch(/\bwhitespace-nowrap\b/)
      expect(tab.className).toMatch(/\bmin-h-11\b/)
    }
  })
})

describe('MobileAlbumCard', () => {
  const album = { service_id: 'a1', name: 'Quarry', artists: ['Basalt'], image_url: null }
  it('collection badge and drag handle have 44px touch areas', () => {
    render(
      <MobileAlbumCard
        album={album}
        exp={{ loading: false, tracks: [] }}
        onExpand={() => {}}
        onToggleSelect={() => {}}
        collectionCount={2}
        dragHandleProps={{}}
      />
    )
    expect(isTouchSized(screen.getByRole('button', { name: '2 collections' }))).toBe(true)
    expect(isTouchSized(screen.getByRole('button', { name: 'Drag to reorder' }))).toBe(true)
  })
})

describe('BulkAddBar', () => {
  it('add and clear buttons are touch sized', () => {
    render(<BulkAddBar selectedAlbums={[]} onOpenPicker={() => {}} onClear={() => {}} bottomOffset={106} />)
    expect(isTouchSized(screen.getByRole('button', { name: 'Add to Collection' }))).toBe(true)
    expect(isTouchSized(screen.getByRole('button', { name: 'Clear selection' }))).toBe(true)
  })
})

describe('DevicePicker', () => {
  it('close button and device rows are touch sized', async () => {
    render(
      <DevicePicker
        onClose={() => {}}
        onFetchDevices={vi.fn().mockResolvedValue([{ id: 'd1', name: 'Phone', type: 'Smartphone', is_active: false }])}
        onDeviceSelected={() => {}}
      />
    )
    expect(isTouchSized(screen.getByRole('button', { name: 'Close device picker' }))).toBe(true)
    const row = await screen.findByTestId('device-row-d1')
    expect(row.className).toMatch(/(^|\s)(max-md:)?min-h-11(\s|$)/)
  })
})

describe('FullScreenNowPlaying', () => {
  const props = {
    state: { is_playing: true, track: TRACK, device: { name: 'Phone', type: 'Smartphone' } },
    open: true,
    onClose: () => {},
    onPlay: () => {},
    onPause: () => {},
    onPrevious: () => {},
    onNext: () => {},
    onSetVolume: () => {},
    onFetchTracks: vi.fn().mockResolvedValue([{ track_number: 1, name: 'Atlas', duration: '4:05', service_id: 't1' }]),
    onPlayTrack: () => {},
    albumSpotifyId: 'abc',
    onOpenDevicePicker: () => {},
  }

  it('keeps the end of the track list clear of the home indicator', () => {
    render(<FullScreenNowPlaying {...props} />)
    const scroller = screen.getByTestId('now-playing-scroll')
    expect(scroller.className).toMatch(/pb-\[env\(safe-area-inset-bottom/)
  })

  it('track rows and the device button are touch sized', async () => {
    render(<FullScreenNowPlaying {...props} />)
    const row = (await screen.findByText('4:05')).closest('div')
    expect(row.className).toMatch(/\bmin-h-11\b/)
    expect(isTouchSized(screen.getByRole('button', { name: /Listening on/ }))).toBe(true)
  })

  it('volume slider has a 44px tall touch area', () => {
    render(<FullScreenNowPlaying {...props} />)
    expect(screen.getByRole('slider', { name: 'Volume' }).className).toMatch(/\bh-11\b/)
  })
})

describe('FolderManagerPage', () => {
  const tags = [{ id: 't1', name: 'Moods', parent_tag_id: null, position: 0 }]
  const render_ = () => render(
    <FolderManagerPage allFolders={tags} onCreate={vi.fn()} onRename={vi.fn()} onDelete={vi.fn()} onMove={vi.fn()} onReorder={vi.fn()} onClose={() => {}} />
  )

  it('row actions are fully visible on touch screens (no hover there)', () => {
    render_()
    const actions = screen.getByRole('button', { name: 'Add subfolder' }).parentElement
    expect(actions.className).toMatch(/pointer-coarse:opacity-100/)
  })

  it('header and row buttons are touch sized', () => {
    render_()
    for (const name of ['Back', 'Add subfolder', 'Delete', 'Drag to reorder']) {
      expect(isTouchSized(screen.getByRole('button', { name }))).toBe(true)
    }
    expect(isTouchSized(screen.getByRole('button', { name: '+ New Folder' }))).toBe(true)
  })
})

describe('CollectionList', () => {
  it('row menu button is visible on touch screens and touch sized', () => {
    render(
      <CollectionList
        collections={[{ id: 'c1', name: 'Car', album_count: 3 }]}
        albumsByCollection={{}}
        onOpen={() => {}}
        onRename={() => {}}
        onDelete={() => {}}
        onReorder={() => {}}
        onEditFolders={() => {}}
      />
    )
    const more = screen.getByRole('button', { name: 'More options' })
    expect(more.className).toMatch(/pointer-coarse:opacity-/)
    expect(isTouchSized(more)).toBe(true)
    expect(isTouchSized(screen.getByRole('button', { name: 'Drag to reorder' }))).toBe(true)
  })
})

describe('BrowserHeader', () => {
  it('back and new buttons are touch sized', () => {
    render(
      <BrowserHeader
        path={[{ id: 'f', name: 'Moods', parent_tag_id: null }]}
        onNavigate={() => {}}
        viewMode="list"
        onViewModeChange={() => {}}
      />
    )
    expect(isTouchSized(screen.getByRole('button', { name: 'Back' }))).toBe(true)
    expect(isTouchSized(screen.getByRole('button', { name: 'New' }))).toBe(true)
  })
})

describe('ViewToggle', () => {
  it('each option is touch sized and the group does not clip their hit areas', () => {
    render(<ViewToggle value="list" onChange={() => {}} />)
    const list = screen.getByRole('button', { name: 'List view' })
    expect(list.className).toMatch(/\btap-target\b/)
    expect(list.className).toMatch(/max-md:min-w-11/)
    expect(list.parentElement.className).not.toMatch(/\boverflow-hidden\b/)
  })
})

describe('CollectionDetailHeader', () => {
  it('back and folders buttons are touch sized', () => {
    render(
      <CollectionDetailHeader
        name="Car"
        albumCount={3}
        onBack={() => {}}
        onDescriptionChange={() => {}}
        allFolders={[]}
        selectedFolderIds={[]}
        onFoldersChange={() => {}}
      />
    )
    expect(isTouchSized(screen.getByRole('button', { name: /Back/ }))).toBe(true)
    expect(isTouchSized(screen.getByRole('button', { name: 'Add to folder' }))).toBe(true)
  })
})

describe('CollectionPicker on mobile', () => {
  it('is a bottom sheet pinned to the bottom edge, not a centred box', () => {
    useIsMobile.mockReturnValue(true)
    render(
      <CollectionPicker albumIds={['a']} collections={[{ id: 'c', name: 'Car' }]} albumCollectionMap={{}} onBulkAdd={() => {}} onCreate={() => {}} onClose={() => {}} />
    )
    const sheet = screen.getByTestId('picker-container')
    expect(sheet.className).toMatch(/\bfixed\b/)
    expect(sheet.className).toMatch(/\bbottom-0\b/)
    expect(sheet.className).not.toMatch(/\brelative\b/)
    useIsMobile.mockReturnValue(false)
  })
})

describe('Artists and Labels rows on mobile', () => {
  const albums = [
    { service_id: 'a1', name: 'OK Computer', artists: ['Radiohead'], label: 'Parlophone', image_url: '/1.jpg', release_date: '1997', added_at: '2024-01-01' },
    { service_id: 'a2', name: 'Kid A', artists: ['Radiohead'], label: 'Parlophone', image_url: '/2.jpg', release_date: '2000', added_at: '2024-02-01' },
  ]
  const props = { albums, search: '', onFetchTracks: vi.fn().mockResolvedValue([]), onPlay: () => {}, onPlayTrack: () => {}, albumCollectionMap: {} }

  it('artist art strip lines up with the row text instead of touching the screen edge', () => {
    useIsMobile.mockReturnValue(true)
    render(<ArtistsView {...props} />)
    const strip = screen.getByTestId('row-art-strip')
    expect(strip.className).toMatch(/\bpx-4\b/)
    expect(strip.className).toMatch(/\bpb-2\b/)
    useIsMobile.mockReturnValue(false)
  })

  it('label art strip lines up with the row text instead of touching the screen edge', () => {
    useIsMobile.mockReturnValue(true)
    render(<LabelsView {...props} />)
    const strip = screen.getByTestId('row-art-strip')
    expect(strip.className).toMatch(/\bpx-4\b/)
    expect(strip.className).toMatch(/\bpb-2\b/)
    useIsMobile.mockReturnValue(false)
  })
})

describe('Collections folder bar on mobile', () => {
  it('is exactly as tall as the other tabs\' top bars (44px tabs + 1px border)', () => {
    render(<BrowserHeader path={[{ id: 'f', name: 'Moods', parent_tag_id: null }]} onNavigate={() => {}} viewMode="list" onViewModeChange={() => {}} />)
    const bar = screen.getByTestId('collections-top-bar')
    expect(bar.className).toMatch(/max-md:h-\[45px\]/)
    expect(bar.className).toMatch(/max-md:py-0/)
  })
})

describe('GroupBrowseToolbar (Artists/Labels)', () => {
  it('sort buttons and the single-album toggle have 44px touch areas that the sort row does not clip', () => {
    render(<GroupBrowseToolbar noun="labels" sort="albums" onSortChange={() => {}} singletons={false} onSingletonsChange={() => {}} singletonsLabel="Show single-album labels" />)
    const group = screen.getByRole('group', { name: 'Sort labels' })
    expect(group.className).toMatch(/max-md:min-h-11/)
    for (const b of group.querySelectorAll('button')) expect(isTouchSized(b)).toBe(true)
    expect(isTouchSized(screen.getByRole('checkbox').closest('label'))).toBe(true)
  })
})
