import { renderHook, act } from '@testing-library/react'
import { useLiveProgress } from './useLiveProgress'

const T0 = new Date('2026-12-16T00:00:00Z').getTime()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
})
afterEach(() => vi.useRealTimers())

describe('useLiveProgress', () => {
  it('advances with the clock while playing', async () => {
    const { result } = renderHook(() => useLiveProgress({ progressMs: 10_000, durationMs: 200_000, playing: true, at: T0 }))
    expect(result.current).toBe(10_000)
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
    expect(result.current).toBe(13_000)
  })

  it('stays put while paused', async () => {
    const { result } = renderHook(() => useLiveProgress({ progressMs: 10_000, durationMs: 200_000, playing: false, at: T0 }))
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(result.current).toBe(10_000)
  })

  it('never runs past the end of the track', async () => {
    const { result } = renderHook(() => useLiveProgress({ progressMs: 199_000, durationMs: 200_000, playing: true, at: T0 }))
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(result.current).toBe(200_000)
  })

  it('counts from when the snapshot was taken, not from when it was shown', () => {
    vi.setSystemTime(T0 + 2_000)
    const { result } = renderHook(() => useLiveProgress({ progressMs: 10_000, durationMs: 200_000, playing: true, at: T0 }))
    expect(result.current).toBe(12_000)
  })

  it('shows the snapshot as is when it has no time', async () => {
    const { result } = renderHook(() => useLiveProgress({ progressMs: 10_000, durationMs: 200_000, playing: true, at: undefined }))
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(result.current).toBe(10_000)
  })

  it('jumps to a new snapshot', async () => {
    const { result, rerender } = renderHook(props => useLiveProgress(props), {
      initialProps: { progressMs: 10_000, durationMs: 200_000, playing: true, at: T0 },
    })
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    rerender({ progressMs: 50_000, durationMs: 200_000, playing: true, at: T0 + 2_000 })
    expect(result.current).toBe(50_000)
  })
})
