import { renderHook, act, waitFor } from '@testing-library/react'
import { useHistorySync, SYNC_MIN_INTERVAL_MS } from './useHistorySync'

const SESSION = { access_token: 'jwt' }
let fetchMock
let logged

beforeEach(() => {
  logged = 0
  fetchMock = vi.fn().mockImplementation(() =>
    Promise.resolve({ ok: true, status: 200, json: async () => ({ logged }) }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const syncCalls = () => fetchMock.mock.calls.filter(([url, opts]) => String(url).endsWith('/home/history/sync') && opts?.method === 'POST')

describe('useHistorySync (#419)', () => {
  it('checks Spotify listening history when the app opens', async () => {
    renderHook(() => useHistorySync({ session: SESSION, trackId: null, onLogged: vi.fn() }))
    await waitFor(() => expect(syncCalls()).toHaveLength(1))
  })

  it('does nothing without a session', async () => {
    renderHook(() => useHistorySync({ session: null, trackId: null, onLogged: vi.fn() }))
    await new Promise(r => setTimeout(r, 10))
    expect(syncCalls()).toHaveLength(0)
  })

  it('tells the app when plays were logged', async () => {
    logged = 2
    const onLogged = vi.fn()
    renderHook(() => useHistorySync({ session: SESSION, trackId: null, onLogged }))
    await waitFor(() => expect(onLogged).toHaveBeenCalledTimes(1))
  })

  it('does not tell the app when nothing was logged', async () => {
    const onLogged = vi.fn()
    renderHook(() => useHistorySync({ session: SESSION, trackId: null, onLogged }))
    await waitFor(() => expect(syncCalls()).toHaveLength(1))
    await new Promise(r => setTimeout(r, 10))
    expect(onLogged).not.toHaveBeenCalled()
  })

  it('checks again when the track changes, at most once per interval', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { rerender } = renderHook(({ trackId }) => useHistorySync({ session: SESSION, trackId, onLogged: vi.fn() }), {
      initialProps: { trackId: 't1' },
    })
    await waitFor(() => expect(syncCalls()).toHaveLength(1))
    rerender({ trackId: 't2' })
    await act(async () => { await Promise.resolve() })
    expect(syncCalls()).toHaveLength(1)
    await act(async () => { vi.advanceTimersByTime(SYNC_MIN_INTERVAL_MS) })
    rerender({ trackId: 't3' })
    await waitFor(() => expect(syncCalls()).toHaveLength(2))
  })

  it('checks again when the app is shown again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderHook(() => useHistorySync({ session: SESSION, trackId: null, onLogged: vi.fn() }))
    await waitFor(() => expect(syncCalls()).toHaveLength(1))
    await act(async () => { vi.advanceTimersByTime(SYNC_MIN_INTERVAL_MS) })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(syncCalls()).toHaveLength(2))
  })
})
