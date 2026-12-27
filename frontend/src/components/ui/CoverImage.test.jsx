import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import CoverImage from './CoverImage'

describe('CoverImage (#397)', () => {
  it('shows the cover', () => {
    const { container } = render(<CoverImage url="https://coverartarchive.org/release-group/a/front-500" name="Blue Train" display={200} />)
    expect(container.querySelector('img').getAttribute('src')).toBe('https://coverartarchive.org/release-group/a/front-250')
  })

  it('shows the no-cover square when there is no url', () => {
    render(<CoverImage url={null} name="Blue Train" display={200} />)
    expect(screen.getByTestId('no-cover')).toBeInTheDocument()
  })

  it('falls back to the no-cover square when the image fails to load', () => {
    const { container } = render(<CoverImage url="https://coverartarchive.org/release-group/a/front-500" name="Blue Train" display={200} />)
    fireEvent.error(container.querySelector('img'))
    expect(screen.getByTestId('no-cover')).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })
})
