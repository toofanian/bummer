import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import Tour from './Tour'

const STEPS = [
  { id: 'one', title: 'First', body: 'First body' },
  { id: 'two', title: 'Second', body: 'Second body', target: '[data-tour="thing"]', view: 'library' },
  { id: 'gone', title: 'Missing', body: 'Never shown', target: '[data-tour="nope"]', optional: true },
  { id: 'three', title: 'Last', body: 'Last body' },
]

afterEach(cleanup)

function setup(props = {}) {
  const onClose = vi.fn()
  const onShowStep = vi.fn()
  render(<Tour steps={STEPS} onClose={onClose} onShowStep={onShowStep} {...props} />)
  return { onClose, onShowStep }
}

describe('Tour (#355)', () => {
  it('leaves out the lead paragraph when a step has none', () => {
    render(<Tour steps={[{ id: 'x', title: 'Only points', points: ['A point'] }]} onClose={() => {}} />)
    expect(document.querySelector('#tour-body p')).toBeNull()
    expect(screen.getByText('A point')).toBeInTheDocument()
  })

  it('shows the first step with a count', () => {
    setup()
    expect(screen.getByRole('dialog', { name: 'First' })).toBeInTheDocument()
    expect(screen.getByText('First body')).toBeInTheDocument()
    expect(screen.getByText('1 of 3')).toBeInTheDocument()
  })

  it('goes to the next step on Next, and tells the app which tab to show', () => {
    const { onShowStep } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('dialog', { name: 'Second' })).toBeInTheDocument()
    expect(onShowStep).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'two', view: 'library' }))
  })

  it('goes to the next step on a tap anywhere on the dimmed screen', () => {
    setup()
    fireEvent.click(screen.getByTestId('tour-backdrop'))
    expect(screen.getByRole('dialog', { name: 'Second' })).toBeInTheDocument()
  })

  it('skips an optional step whose part of the app is not there', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('dialog', { name: 'Last' })).toBeInTheDocument()
    expect(screen.getByText('3 of 3')).toBeInTheDocument()
  })

  it('shows an optional step when its part of the app is there', () => {
    const el = document.createElement('div')
    el.setAttribute('data-tour', 'nope')
    document.body.appendChild(el)
    try {
      setup()
      expect(screen.getByText('1 of 4')).toBeInTheDocument()
    } finally {
      el.remove()
    }
  })

  it('ends with Done on the last step', () => {
    const { onClose } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('goes back a step', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('dialog', { name: 'First' })).toBeInTheDocument()
  })

  it('has no Back on the first step', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
  })

  it('can be skipped at any step', () => {
    const { onClose } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes on Escape and moves with the arrow keys', () => {
    const { onClose } = setup()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByRole('dialog', { name: 'Second' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(screen.getByRole('dialog', { name: 'First' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not advance when the card itself is tapped', () => {
    setup()
    fireEvent.click(screen.getByText('First body'))
    expect(screen.getByRole('dialog', { name: 'First' })).toBeInTheDocument()
  })
})

describe('spotlightBox (#355)', () => {
  it('pads the target and keeps it inside the screen', async () => {
    const { spotlightBox } = await import('./tourLayout')
    const view = { width: 400, height: 800 }
    expect(spotlightBox({ left: 0, top: 0, right: 400, bottom: 44 }, view)).toEqual({ left: 2, top: 2, width: 396, height: 48 })
    expect(spotlightBox({ left: 100, top: 100, right: 120, bottom: 120 }, view)).toEqual({ left: 94, top: 94, width: 32, height: 32 })
  })
})

describe('placeCard (#391)', () => {
  const desk = { width: 1440, height: 900 }
  const phone = { width: 393, height: 852 }

  it('keeps one left edge and width: right side on desktop, full width on the phone', async () => {
    const { placeCard } = await import('./tourLayout')
    for (const rect of [null, { left: 1283, top: 95, right: 1317, bottom: 127, width: 34, height: 32 }, { left: 0, top: 814, right: 1440, bottom: 900, width: 1440, height: 86 }]) {
      const p = placeCard(rect, 240, desk)
      expect([p.left, p.width]).toEqual([1052, 340])
    }
    for (const rect of [null, { left: 0, top: 0, right: 393, bottom: 45, width: 393, height: 45 }, { left: 0, top: 553, right: 393, bottom: 609, width: 393, height: 56 }]) {
      const p = placeCard(rect, 240, phone)
      expect([p.left, p.width]).toEqual([12, 369])
    }
  })

  it('goes below the highlight when it fits there, else above it', async () => {
    const { placeCard } = await import('./tourLayout')
    expect(placeCard({ left: 0, top: 0, right: 393, bottom: 45, width: 393, height: 45 }, 240, phone).top).toBe(63)
    expect(placeCard({ left: 0, top: 553, right: 393, bottom: 609, width: 393, height: 56 }, 240, phone).top).toBe(295)
  })

  it('beside a highlight it does not cover, it lines up with it', async () => {
    const { placeCard } = await import('./tourLayout')
    // the desktop filter column, full height on the left
    expect(placeCard({ left: 50, top: 0, right: 294, bottom: 826, width: 244, height: 826 }, 240, desk).top).toBe(12)
  })

  it('sits in the middle without a highlight', async () => {
    const { placeCard } = await import('./tourLayout')
    expect(placeCard(null, 240, phone).top).toBe(306)
  })
})

describe('card (#391)', () => {
  it('scrolls a step’s target to the top of its page when the step asks', async () => {
    const el = document.createElement('div')
    el.dataset.tour = 'low'
    el.getBoundingClientRect = () => ({ left: 0, top: 10, right: 50, bottom: 30, width: 50, height: 20 })
    el.scrollIntoView = vi.fn()
    document.body.appendChild(el)
    render(<Tour steps={[{ id: 'low', title: 'Low', target: '[data-tour="low"]', scroll: true }]} onClose={() => {}} />)
    await waitFor(() => expect(el.scrollIntoView).toHaveBeenCalled())
    el.remove()
  })


  it('is a little see-through, with the spotlight drawn behind it', () => {
    render(<Tour steps={STEPS} onClose={() => {}} />)
    const card = screen.getByRole('dialog')
    expect(card.className).toMatch(/bg-surface\/\d+/)
    const overlay = document.querySelector('[data-tour-overlay]')
    expect([...overlay.children].indexOf(card)).toBeGreaterThan(0)
  })

  it('keeps its left edge and width from step to step', () => {
    render(<Tour steps={STEPS} onClose={() => {}} />)
    const card = () => screen.getByRole('dialog')
    const first = { left: card().style.left, width: card().style.width }
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(card()).toHaveAccessibleName('Second')
    expect({ left: card().style.left, width: card().style.width }).toEqual(first)
    expect(card().style.height).toBe('')
  })
})

describe('button names in the text (#355)', () => {
  it('sets **names** in bold', () => {
    render(<Tour steps={[{ id: 'a', title: 'A', body: 'Tap **Next** or **Skip tour**.' }]} onClose={() => {}} />)
    const strong = document.querySelectorAll('#tour-body strong')
    expect([...strong].map(s => s.textContent)).toEqual(['Next', 'Skip tour'])
    expect(screen.getByText(/Tap/).textContent).toBe('Tap Next or Skip tour.')
  })
})

describe('bullet points (#355)', () => {
  it('shows a step’s points as a list under its text', () => {
    render(<Tour steps={[{ id: 'a', title: 'A', body: 'Lead.', points: ['**Added**: newest', '**Played**: lately'] }]} onClose={() => {}} />)
    const items = screen.getAllByRole('listitem')
    expect(items.map(li => li.textContent)).toEqual(['Added: newest', 'Played: lately'])
    expect(items[0].querySelector('strong').textContent).toBe('Added')
  })
})
