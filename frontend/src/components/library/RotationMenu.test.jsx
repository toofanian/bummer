import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { RotationSymbol } from './RotationMenu'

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
