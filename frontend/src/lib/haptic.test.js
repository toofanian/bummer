import { describe, it, expect, vi, afterEach } from 'vitest'
import { lightHaptic } from './haptic'

describe('lightHaptic', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('uses navigator.vibrate where there is one', () => {
    const vibrate = vi.fn()
    vi.stubGlobal('navigator', { ...navigator, vibrate })
    lightHaptic()
    expect(vibrate).toHaveBeenCalledWith(10)
  })

  it('otherwise toggles a hidden switch (iOS) and leaves nothing behind', () => {
    vi.stubGlobal('navigator', { ...navigator, vibrate: undefined })
    const clicks = vi.fn()
    document.addEventListener('click', clicks)
    lightHaptic()
    document.removeEventListener('click', clicks)
    expect(clicks).toHaveBeenCalled()
    expect(clicks.mock.calls[0][0].target.tagName).toBe('LABEL')
    expect(document.querySelector('input[switch]')).toBeNull()
  })
})
