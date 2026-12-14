import { describe, it, expect, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useOnlineStatus } from './useOnlineStatus'

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value })
}

describe('useOnlineStatus', () => {
  afterEach(() => setOnline(true))

  it('starts from navigator.onLine', () => {
    setOnline(false)
    const { result } = renderHook(() => useOnlineStatus())
    expect(result.current).toBe(false)
  })

  it('follows online/offline events', () => {
    setOnline(true)
    const { result } = renderHook(() => useOnlineStatus())
    act(() => { setOnline(false); window.dispatchEvent(new Event('offline')) })
    expect(result.current).toBe(false)
    act(() => { setOnline(true); window.dispatchEvent(new Event('online')) })
    expect(result.current).toBe(true)
  })
})
