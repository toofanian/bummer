import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import VirtualList from './VirtualList'
import VirtualGrid from './VirtualGrid'
import { stubLayout } from '../../test/layout'
import { resetSavedScrollPositions } from '../../hooks/useVirtualRows'

const items = Array.from({ length: 1000 }, (_, i) => ({ id: `a${i}`, name: `Album ${i}` }))

function List(props) {
  return (
    <div data-scroller="" data-testid="scroller" style={{ overflowY: 'auto' }}>
      <VirtualList
        items={items}
        getKey={a => a.id}
        estimateSize={50}
        renderItem={a => <div data-testid="row">{a.name}</div>}
        {...props}
      />
    </div>
  )
}

function scrollTo(el, top) {
  act(() => {
    el.scrollTop = top
    fireEvent.scroll(el)
  })
}

let unstub
beforeEach(() => {
  unstub = stubLayout({ viewport: 300, row: 50 })
  resetSavedScrollPositions()
})
afterEach(() => unstub())

describe('VirtualList', () => {
  it('renders only the rows near the viewport', () => {
    render(<List overscan={2} />)
    const rows = screen.getAllByTestId('row')
    // 300px / 50px = 6 visible rows + 2 overscan
    expect(rows.length).toBeLessThan(12)
    expect(rows[0]).toHaveTextContent('Album 0')
    expect(screen.queryByText('Album 999')).not.toBeInTheDocument()
  })

  it('stands in for the rows not rendered with padding', () => {
    const { container } = render(<List overscan={2} />)
    const list = container.querySelector('[data-scroller] > div')
    const rendered = screen.getAllByTestId('row').length
    expect(parseInt(list.style.paddingBottom, 10)).toBe((1000 - rendered) * 50)
  })

  it('renders the rows at the scroll position', () => {
    render(<List overscan={2} />)
    scrollTo(screen.getByTestId('scroller'), 25000)
    expect(screen.getByText('Album 500')).toBeInTheDocument()
    expect(screen.queryByText('Album 0')).not.toBeInTheDocument()
  })

  it('restores the scroll position for the same restoreKey after remounting', () => {
    const { unmount } = render(<List restoreKey="albums" />)
    scrollTo(screen.getByTestId('scroller'), 25000)
    unmount()
    render(<List restoreKey="albums" />)
    expect(screen.getByTestId('scroller').scrollTop).toBe(25000)
    expect(screen.getByText('Album 500')).toBeInTheDocument()
  })

  it('starts a list with a new restoreKey at the top of a shared scroller', () => {
    const { rerender } = render(<List key="a" restoreKey="albums" />)
    scrollTo(screen.getByTestId('scroller'), 25000)
    rerender(<List key="b" restoreKey="artists" />)
    expect(screen.getByTestId('scroller').scrollTop).toBe(0)
  })

  it('scrolls back to the top when the resetKey changes', () => {
    const { rerender } = render(<List resetKey="az" />)
    scrollTo(screen.getByTestId('scroller'), 25000)
    rerender(<List resetKey="za" />)
    expect(screen.getByTestId('scroller').scrollTop).toBe(0)
  })
})

describe('VirtualGrid', () => {
  function Grid(props) {
    return (
      <div data-scroller="" data-testid="scroller" style={{ overflowY: 'auto' }}>
        <VirtualGrid
          items={items}
          getKey={a => a.id}
          columns={4}
          estimateRowHeight={() => 50}
          rowClassName="grid grid-cols-4"
          renderItem={a => <div key={a.id} data-testid="tile">{a.name}</div>}
          {...props}
        />
      </div>
    )
  }

  it('renders rows of tiles near the viewport only', () => {
    render(<Grid />)
    const tiles = screen.getAllByTestId('tile')
    expect(tiles.length % 4).toBe(0)
    expect(tiles.length).toBeLessThan(60)
    expect(tiles[0]).toHaveTextContent('Album 0')
    expect(tiles[3].parentElement).toBe(tiles[0].parentElement)
    expect(tiles[4].parentElement).not.toBe(tiles[0].parentElement)
  })

  it('renders the tiles at the scroll position', () => {
    render(<Grid />)
    // row 100 → tiles 400-403
    scrollTo(screen.getByTestId('scroller'), 5000)
    expect(screen.getByText('Album 400')).toBeInTheDocument()
    expect(screen.queryByText('Album 0')).not.toBeInTheDocument()
  })

  it('renders a short last row', () => {
    render(<Grid items={items.slice(0, 6)} />)
    expect(screen.getAllByTestId('tile')).toHaveLength(6)
  })
})
