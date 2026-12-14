import { renderHook, act } from '@testing-library/react'
import { useCollectionsViewMode } from './useCollectionsViewMode'

const STORAGE_KEY = 'bummer.collectionsView'

describe('useCollectionsViewMode', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it("returns default 'grid' when localStorage is empty", () => {
    const { result } = renderHook(() => useCollectionsViewMode())
    expect(result.current[0]).toBe('grid')
  })

  it('returns persisted value when localStorage has a valid value', () => {
    localStorage.setItem(STORAGE_KEY, 'list')
    const { result } = renderHook(() => useCollectionsViewMode())
    expect(result.current[0]).toBe('list')
  })

  it('setter updates state and writes to localStorage', () => {
    const { result } = renderHook(() => useCollectionsViewMode())
    act(() => result.current[1]('list'))
    expect(result.current[0]).toBe('list')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('list')
  })

  it("falls back to default when persisted value is invalid", () => {
    localStorage.setItem(STORAGE_KEY, 'something-bogus')
    const { result } = renderHook(() => useCollectionsViewMode())
    expect(result.current[0]).toBe('grid')
  })
})

describe('useCollectionsViewMode setter', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('ignores invalid values', () => {
    const { result } = renderHook(() => useCollectionsViewMode())
    act(() => result.current[1]('bogus'))
    expect(result.current[0]).toBe('grid')
    expect(localStorage.getItem(STORAGE_KEY)).toBe(null)
  })

  it('keeps the same identity across renders', () => {
    const { result, rerender } = renderHook(() => useCollectionsViewMode())
    const first = result.current[1]
    act(() => first('list'))
    rerender()
    expect(result.current[1]).toBe(first)
  })
})
