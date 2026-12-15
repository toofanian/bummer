import { renderHook, render, screen, act } from '@testing-library/react'
import { createElement } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useLazyRender } from './useLazyRender'

let intersectionCallback = null
const mockObserverInstance = {
  observe: vi.fn(),
  disconnect: vi.fn(),
  unobserve: vi.fn(),
}

beforeEach(() => {
  vi.restoreAllMocks()
  intersectionCallback = null
  mockObserverInstance.observe.mockClear()
  mockObserverInstance.disconnect.mockClear()
  global.IntersectionObserver = vi.fn(function (callback) {
    intersectionCallback = callback
    return mockObserverInstance
  })
})

// Simulate mounting the sentinel DOM node via the callback ref
function mountSentinel(result) {
  act(() => {
    result.current.sentinelRef(document.createElement('div'))
  })
}

describe('useLazyRender', () => {
  it('returns first batchSize items as visible', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({ id: i }))
    const { result } = renderHook(() => useLazyRender(items, 30))
    expect(result.current.visible).toHaveLength(30)
    expect(result.current.hasMore).toBe(true)
    expect(result.current.sentinelRef).toBeDefined()
  })

  it('returns all items when list is smaller than batchSize', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: i }))
    const { result } = renderHook(() => useLazyRender(items, 30))
    expect(result.current.visible).toHaveLength(10)
    expect(result.current.hasMore).toBe(false)
  })

  it('loads next batch when intersection fires', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({ id: i }))
    const { result } = renderHook(() => useLazyRender(items, 20))
    expect(result.current.visible).toHaveLength(20)

    mountSentinel(result)

    act(() => {
      intersectionCallback([{ isIntersecting: true }])
    })

    expect(result.current.visible).toHaveLength(40)
    expect(result.current.hasMore).toBe(true)
  })

  it('does not exceed items length', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({ id: i }))
    const { result } = renderHook(() => useLazyRender(items, 20))

    mountSentinel(result)

    act(() => {
      intersectionCallback([{ isIntersecting: true }])
    })

    expect(result.current.visible).toHaveLength(25)
    expect(result.current.hasMore).toBe(false)
  })

  it('resets visibleCount when items identity changes', () => {
    const items1 = Array.from({ length: 50 }, (_, i) => ({ id: i }))
    const { result, rerender } = renderHook(
      ({ items }) => useLazyRender(items, 20),
      { initialProps: { items: items1 } }
    )

    mountSentinel(result)

    act(() => {
      intersectionCallback([{ isIntersecting: true }])
    })
    expect(result.current.visible).toHaveLength(40)

    const items2 = Array.from({ length: 50 }, (_, i) => ({ id: i + 100 }))
    rerender({ items: items2 })

    expect(result.current.visible).toHaveLength(20)
  })

  it('ignores intersection when not isIntersecting', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({ id: i }))
    const { result } = renderHook(() => useLazyRender(items, 20))

    mountSentinel(result)

    act(() => {
      intersectionCallback([{ isIntersecting: false }])
    })

    expect(result.current.visible).toHaveLength(20)
  })

  it('keeps the next batch when intersection fires before mount effects run', () => {
    // A browser may deliver the first IntersectionObserver callback before
    // React runs the component's passive effects (and on a slow machine
    // that is likely). Model it by reporting intersection as soon as the
    // sentinel is observed, during the commit that mounts it.
    global.IntersectionObserver = vi.fn(function (callback) {
      return {
        observe: () => callback([{ isIntersecting: true }]),
        disconnect: vi.fn(),
        unobserve: vi.fn(),
      }
    })
    const items = Array.from({ length: 25 }, (_, i) => ({ id: i }))
    function List() {
      const { visible, hasMore, sentinelRef } = useLazyRender(items, 20)
      return createElement(
        'div',
        null,
        visible.map(item => createElement('span', { key: item.id, 'data-testid': `item-${item.id}` })),
        hasMore && createElement('div', { ref: sentinelRef, 'data-testid': 'sentinel' }),
      )
    }

    render(createElement(List))

    expect(screen.getByTestId('item-24')).toBeInTheDocument()
    expect(screen.queryByTestId('sentinel')).not.toBeInTheDocument()
  })

  it('returns empty visible for empty items', () => {
    const { result } = renderHook(() => useLazyRender([], 30))
    expect(result.current.visible).toHaveLength(0)
    expect(result.current.hasMore).toBe(false)
  })
})

describe('useLazyRender — minVisible', () => {
  it('reveals at least minVisible items', () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ id: i }))
    const { result, rerender } = renderHook(
      ({ min }) => useLazyRender(items, 30, min),
      { initialProps: { min: 0 } },
    )
    expect(result.current.visible).toHaveLength(30)
    rerender({ min: 75 })
    expect(result.current.visible).toHaveLength(75)
    expect(result.current.hasMore).toBe(true)
  })

  it('keeps revealed items after minVisible drops back to 0', () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ id: i }))
    const { result, rerender } = renderHook(
      ({ min }) => useLazyRender(items, 30, min),
      { initialProps: { min: 75 } },
    )
    expect(result.current.visible).toHaveLength(75)
    rerender({ min: 0 })
    expect(result.current.visible).toHaveLength(75)
  })
})

describe('useLazyRender resetKey (#232)', () => {
  const make = n => Array.from({ length: n }, (_, i) => ({ id: i }))

  it('keeps the rows already shown when the list refreshes with the same resetKey', () => {
    const { result, rerender } = renderHook(
      ({ items, key }) => useLazyRender(items, 30, 0, key),
      { initialProps: { items: make(100), key: 'added_at:desc' } },
    )
    mountSentinel(result)
    act(() => { intersectionCallback([{ isIntersecting: true }]) })
    expect(result.current.visible).toHaveLength(60)

    // Background refresh (new array, same sort): stays at 60
    rerender({ items: make(101), key: 'added_at:desc' })
    expect(result.current.visible).toHaveLength(60)
  })

  it('goes back to the first batch when the resetKey changes', () => {
    const { result, rerender } = renderHook(
      ({ items, key }) => useLazyRender(items, 30, 0, key),
      { initialProps: { items: make(100), key: 'a' } },
    )
    mountSentinel(result)
    act(() => { intersectionCallback([{ isIntersecting: true }]) })
    rerender({ items: make(100), key: 'b' })
    expect(result.current.visible).toHaveLength(30)
  })
})
