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
import DevicePicker from './components/DevicePicker'
import FullScreenNowPlaying from './components/FullScreenNowPlaying'
import FolderManagerPage from './components/FolderManagerPage'
import CollectionDetailHeader from './components/CollectionDetailHeader'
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
  it('tag badge and drag handle have 44px touch areas', () => {
    render(
      <MobileAlbumCard
        album={album}
        exp={{ loading: false, tracks: [] }}
        onExpand={() => {}}
        onEditTags={() => {}}
        collectionCount={2}
        dragHandleProps={{}}
      />
    )
    expect(isTouchSized(screen.getByRole('button', { name: '2 tags' }))).toBe(true)
    expect(isTouchSized(screen.getByRole('button', { name: 'Drag to reorder' }))).toBe(true)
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

