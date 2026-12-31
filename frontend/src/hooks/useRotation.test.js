import { describe, it, expect, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useRotation } from './useRotation'
import { NOTICE_EVENT } from '../notices'

describe('useRotation (#312)', () => {
  it('loads every album rotation once enabled', async () => {
    const fetchAll = vi.fn().mockResolvedValue({ a: { tier: null, rotation: 'core' }, b: { tier: 'S', rotation: null } })
    const { result, rerender } = renderHook(p => useRotation(p), { initialProps: { enabled: false, fetchAll, save: vi.fn() } })
    expect(fetchAll).not.toHaveBeenCalled()
    rerender({ enabled: true, fetchAll, save: vi.fn() })
    await waitFor(() => expect(result.current.rotationMap).toEqual({ a: 'core' }))
    rerender({ enabled: true, fetchAll, save: vi.fn() })
    expect(fetchAll).toHaveBeenCalledTimes(1)
  })

  it('tries the load again next time if it failed', async () => {
    const fetchAll = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ a: { rotation: 'low' } })
    const { result, rerender } = renderHook(p => useRotation(p), { initialProps: { enabled: true, fetchAll, save: vi.fn() } })
    await waitFor(() => expect(fetchAll).toHaveBeenCalledTimes(1))
    rerender({ enabled: false, fetchAll, save: vi.fn() })
    rerender({ enabled: true, fetchAll, save: vi.fn() })
    await waitFor(() => expect(result.current.rotationMap).toEqual({ a: 'low' }))
  })

  it('moves a level to the album that took over its id, keeping one set there (#397)', async () => {
    const fetchAll = vi.fn().mockResolvedValue({ 'mb:1': { rotation: 'core' }, 'mb:2': { rotation: 'low' }, sp2: { rotation: 'high' } })
    const { result } = renderHook(() => useRotation({ enabled: true, fetchAll, save: vi.fn() }))
    await waitFor(() => expect(result.current.rotationMap['mb:1']).toBe('core'))
    act(() => { result.current.moveRotation('mb:1', 'sp1'); result.current.moveRotation('mb:2', 'sp2') })
    expect(result.current.rotationMap).toEqual({ sp1: 'core', sp2: 'high' })
  })

  it('shows a new level at once and saves it', async () => {
    const save = vi.fn().mockResolvedValue()
    const { result } = renderHook(() => useRotation({ enabled: true, fetchAll: () => Promise.resolve({}), save }))
    await act(async () => { await result.current.setRotation('a', 'high') })
    expect(result.current.rotationMap).toEqual({ a: 'high' })
    expect(save).toHaveBeenCalledWith('a', 'high')
    await act(async () => { await result.current.setRotation('a', null) })
    expect(result.current.rotationMap).toEqual({})
    expect(save).toHaveBeenLastCalledWith('a', null)
  })

  it('puts the old level back and says so when the save fails', async () => {
    const notices = []
    const onNotice = e => notices.push(e.detail.text)
    window.addEventListener(NOTICE_EVENT, onNotice)
    const save = vi.fn().mockRejectedValue(new Error('nope'))
    const { result } = renderHook(() => useRotation({ enabled: true, fetchAll: () => Promise.resolve({ a: { rotation: 'core' } }), save }))
    await waitFor(() => expect(result.current.rotationMap).toEqual({ a: 'core' }))
    await act(async () => { await result.current.setRotation('a', 'low') })
    expect(result.current.rotationMap).toEqual({ a: 'core' })
    expect(notices[0]).toMatch(/Couldn't save the rotation/)
    window.removeEventListener(NOTICE_EVENT, onNotice)
  })
})
