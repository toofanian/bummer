import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import AlbumInfoButton from './AlbumInfoButton'

describe('AlbumInfoButton', () => {
  it('opens details without triggering the parent click', () => {
    const onShowDetails = vi.fn()
    const onParent = vi.fn()
    render(
      <div onClick={onParent}>
        <AlbumInfoButton album={{ service_id: 'a1', name: 'Kid A' }} onShowDetails={onShowDetails} />
      </div>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Album details: Kid A' }))
    expect(onShowDetails).toHaveBeenCalledWith('a1', { service_id: 'a1', name: 'Kid A' })
    expect(onParent).not.toHaveBeenCalled()
  })

  it('stops pointerdown so a parent long-press does not start', () => {
    const onPointerDown = vi.fn()
    render(
      <div onPointerDown={onPointerDown}>
        <AlbumInfoButton album={{ service_id: 'a1', name: 'Kid A' }} onShowDetails={vi.fn()} />
      </div>
    )
    fireEvent.pointerDown(screen.getByRole('button'))
    expect(onPointerDown).not.toHaveBeenCalled()
  })

  it('shows a hover tooltip on desktop', () => {
    render(<AlbumInfoButton album={{ service_id: 'a1', name: 'Kid A' }} onShowDetails={vi.fn()} />)
    expect(screen.getByRole('button')).toHaveAttribute('title', 'Album details')
  })

  it('on tiles, stays hidden until the tile is hovered (desktop only)', () => {
    render(<AlbumInfoButton album={{ service_id: 'a1', name: 'Kid A' }} onShowDetails={vi.fn()} />)
    const btn = screen.getByRole('button')
    expect(btn).toHaveClass('hidden')
    expect(btn).toHaveClass('group-hover:flex')
  })

  it('inline in a row, is always visible', () => {
    render(<AlbumInfoButton album={{ service_id: 'a1', name: 'Kid A' }} onShowDetails={vi.fn()} inline />)
    const btn = screen.getByRole('button')
    expect(btn).not.toHaveClass('hidden')
    expect(btn).toHaveClass('flex')
  })
})
