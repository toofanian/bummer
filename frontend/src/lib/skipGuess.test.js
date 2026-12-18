import { describe, it, expect } from 'vitest'
import { skipGuess } from './skipGuess'

const tracks = [
  { service_id: 't1', name: 'One', duration_ms: 1000, artists: ['A'] },
  { service_id: 't2', name: 'Two', duration_ms: 2000, artists: ['A', 'B'] },
  { service_id: 't3', name: 'Three', duration_ms: 3000, artists: ['A'] },
]
const playing = (id, progress = 10_000) => ({ service_id: id, name: 'x', progress_ms: progress, duration_ms: 1, album: 'Al', artists: ['A'] })

describe('skipGuess (#344)', () => {
  it('next is the following track on the album, from its start', () => {
    expect(skipGuess(tracks, playing('t1'), 1)).toEqual({ service_id: 't2', name: 'Two', duration_ms: 2000, artists: ['A', 'B'], progress_ms: 0 })
  })

  it('previous early in a track is the track before', () => {
    expect(skipGuess(tracks, playing('t2', 1500), -1)).toMatchObject({ service_id: 't1', name: 'One', progress_ms: 0 })
  })

  it('previous later in a track restarts it, as Spotify does', () => {
    expect(skipGuess(tracks, playing('t2', 9000), -1)).toEqual({ progress_ms: 0 })
  })

  it('no guess past either end of the album, or without the track list', () => {
    expect(skipGuess(tracks, playing('t3'), 1)).toBeNull()
    expect(skipGuess(tracks, playing('t1', 100), -1)).toBeNull()
    expect(skipGuess(null, playing('t1'), 1)).toBeNull()
    expect(skipGuess(tracks, playing('zzz'), 1)).toBeNull()
    expect(skipGuess(tracks, null, 1)).toBeNull()
  })

  it('finds the playing track by name when its id differs (relinked)', () => {
    expect(skipGuess(tracks, { name: 'Two', service_id: 'other', progress_ms: 0 }, 1)).toMatchObject({ name: 'Three' })
  })
})
