import { renderHook, act } from '@testing-library/react'
import { beforeEach, describe, it, expect } from 'vitest'
import { useStoredState } from './useStoredState'

const isColor = v => ['red', 'blue'].includes(v)

beforeEach(() => localStorage.clear())

describe('useStoredState', () => {
  it('starts from the fallback when nothing is stored', () => {
    const { result } = renderHook(() => useStoredState('k', isColor, 'red'))
    expect(result.current[0]).toBe('red')
  })

  it('starts from a valid stored value', () => {
    localStorage.setItem('k', 'blue')
    const { result } = renderHook(() => useStoredState('k', isColor, 'red'))
    expect(result.current[0]).toBe('blue')
  })

  it('ignores a stored value that is no longer valid', () => {
    localStorage.setItem('k', 'green')
    const { result } = renderHook(() => useStoredState('k', isColor, 'red'))
    expect(result.current[0]).toBe('red')
  })

  it('saves every change', () => {
    const { result } = renderHook(() => useStoredState('k', isColor, 'red'))
    act(() => result.current[1]('blue'))
    expect(result.current[0]).toBe('blue')
    expect(localStorage.getItem('k')).toBe('blue')
  })

  it('still works when storage throws', () => {
    const real = globalThis.localStorage
    const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('full') } }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => broken })
    try {
      const { result } = renderHook(() => useStoredState('k', isColor, 'red'))
      expect(result.current[0]).toBe('red')
      act(() => result.current[1]('blue'))
      expect(result.current[0]).toBe('blue')
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => real })
    }
  })
})
