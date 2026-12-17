import { renderHook, act } from '@testing-library/react'
import { useStoredState } from './useStoredState'

const KEY = 'test.stored'
const isAB = v => v === 'a' || v === 'b'

describe('useStoredState', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('returns the fallback when nothing is stored', () => {
    const { result } = renderHook(() => useStoredState(KEY, isAB, 'a'))
    expect(result.current[0]).toBe('a')
  })

  it('returns a valid stored value', () => {
    localStorage.setItem(KEY, 'b')
    const { result } = renderHook(() => useStoredState(KEY, isAB, 'a'))
    expect(result.current[0]).toBe('b')
  })

  it('ignores an invalid stored value', () => {
    localStorage.setItem(KEY, 'zzz')
    const { result } = renderHook(() => useStoredState(KEY, isAB, 'a'))
    expect(result.current[0]).toBe('a')
  })

  it('setter updates state and localStorage', () => {
    const { result } = renderHook(() => useStoredState(KEY, isAB, 'a'))
    act(() => result.current[1]('b'))
    expect(result.current[0]).toBe('b')
    expect(localStorage.getItem(KEY)).toBe('b')
  })

  it('setter keeps the same identity across renders', () => {
    const { result, rerender } = renderHook(() => useStoredState(KEY, isAB, 'a'))
    const first = result.current[1]
    act(() => first('b'))
    rerender()
    expect(result.current[1]).toBe(first)
  })

  it('still works when storage throws', () => {
    const real = globalThis.localStorage
    const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('full') } }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => broken })
    try {
      const { result } = renderHook(() => useStoredState(KEY, isAB, 'a'))
      expect(result.current[0]).toBe('a')
      act(() => result.current[1]('b'))
      expect(result.current[0]).toBe('b')
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => real })
    }
  })
})
