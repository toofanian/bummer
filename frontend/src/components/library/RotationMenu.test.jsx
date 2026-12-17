import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { RotationSymbol, RotationChooser } from './RotationMenu'

describe('RotationSymbol (#333)', () => {
  it('draws Core as a single solid star, not chevrons', () => {
    const { container } = render(<RotationSymbol level="core" />)
    const svg = container.querySelector('[data-rotation-symbol="core"]')
    expect(svg).not.toBeNull()
    expect(svg.querySelectorAll('path')).toHaveLength(1)
    expect(svg.querySelector('[data-shape="star"]')).not.toBeNull()
  })

  it('keeps High and Low as three chevron slots', () => {
    for (const level of ['high', 'low']) {
      const { container } = render(<RotationSymbol level={level} />)
      expect(container.querySelectorAll('path')).toHaveLength(3)
    }
  })
})

describe('RotationChooser sheet (#348)', () => {
  it('shows the album it sets, like the Tags sheet', () => {
    const album = { service_id: 'x', name: 'Blue Train', artists: ['John Coltrane'], image_url: 'https://i.example/c.jpg' }
    render(<RotationChooser isMobile album={album} value="high" onPick={() => {}} onClose={() => {}} />)
    const sheet = screen.getByRole('dialog', { name: 'Rotation' })
    const subject = within(sheet).getByTestId('rotation-subject')
    expect(subject).toHaveTextContent('Blue Train')
    expect(subject).toHaveTextContent('John Coltrane')
    expect(subject.querySelector('img')).not.toBeNull()
  })
})
