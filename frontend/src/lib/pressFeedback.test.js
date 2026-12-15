import { describe, it, expect, vi } from 'vitest'
import { enablePressFeedback } from './pressFeedback'

describe('enablePressFeedback (#287)', () => {
  it('adds a passive touchstart listener so iOS Safari applies :active on tap', () => {
    const doc = { addEventListener: vi.fn() }
    enablePressFeedback(doc)
    expect(doc.addEventListener).toHaveBeenCalledWith('touchstart', expect.any(Function), { passive: true })
  })
})
