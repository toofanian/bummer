import { describe, it, expect } from 'vitest'
import { findNowPlayingAlbum, isPlayingTrack } from './nowPlaying'

const untrue = { service_id: 'untrue-uk', name: 'Untrue' }
const kid = { service_id: 'kida', name: 'Kid A' }
const albums = [kid, untrue]

describe('findNowPlayingAlbum', () => {
  it('finds the album by the track album id', () => {
    const playback = { track: { album_service_id: 'kida', album: 'Kid A' }, context_uri: null }
    expect(findNowPlayingAlbum(albums, playback)).toBe(kid)
  })

  it('falls back to the album being played when Spotify relinked the track (#308)', () => {
    // Relinked: the item is another release with its own album id.
    const playback = {
      track: { album_service_id: 'untrue-us', album: 'Untrue' },
      context_uri: 'spotify:album:untrue-uk',
    }
    expect(findNowPlayingAlbum(albums, playback)).toBe(untrue)
  })

  it('falls back to the album name only without an album id', () => {
    expect(findNowPlayingAlbum(albums, { track: { album: 'Untrue' } })).toBe(untrue)
    const playback = { track: { album_service_id: 'other', album: 'Untrue' }, context_uri: 'spotify:playlist:x' }
    expect(findNowPlayingAlbum(albums, playback)).toBeUndefined()
  })

  it('returns undefined when nothing is playing', () => {
    expect(findNowPlayingAlbum(albums, { track: null })).toBeUndefined()
  })
})

describe('isPlayingTrack', () => {
  const track = { service_id: 'orig', name: 'Archangel' }

  it('matches the track id', () => {
    expect(isPlayingTrack(track, { service_id: 'orig', name: 'Different' })).toBe(true)
  })

  it('matches the relinked-from id', () => {
    expect(isPlayingTrack(track, { service_id: 'relinked', linked_from_service_id: 'orig', name: 'Different' })).toBe(true)
  })

  it('matches the name', () => {
    expect(isPlayingTrack(track, { service_id: 'x', name: 'Archangel' })).toBe(true)
  })

  it('does not match another track or nothing playing', () => {
    expect(isPlayingTrack(track, { service_id: 'x', name: 'Near Dark' })).toBe(false)
    expect(isPlayingTrack(track, null)).toBe(false)
  })
})
