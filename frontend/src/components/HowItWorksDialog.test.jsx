import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import HowItWorksDialog from './HowItWorksDialog'
import { HOW_IT_WORKS } from '../lib/howItWorks'

describe('HowItWorksDialog (#446)', () => {
  it('lists every question, closed, and opens one answer at a tap', () => {
    render(<HowItWorksDialog desktop onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog', { name: /how it works/i })
    for (const entry of HOW_IT_WORKS) expect(dialog).toHaveTextContent(entry.question)
    const plays = screen.getByRole('button', { name: /what counts as a play/i })
    expect(plays).toHaveAttribute('aria-expanded', 'false')
    expect(dialog).not.toHaveTextContent(/three of its tracks/i)
    fireEvent.click(plays)
    expect(plays).toHaveAttribute('aria-expanded', 'true')
    expect(dialog).toHaveTextContent(/three of its tracks/i)
    fireEvent.click(plays)
    expect(plays).toHaveAttribute('aria-expanded', 'false')
  })

  it('links to the privacy policy instead of repeating it', () => {
    render(<HowItWorksDialog desktop onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /what does bummer keep/i }))
    const link = screen.getByRole('link', { name: /privacy policy/i })
    expect(link).toHaveAttribute('href', '/privacy')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('closes on Done (desktop) and in the bottom sheet on phone', async () => {
    const onClose = vi.fn()
    const { unmount } = render(<HowItWorksDialog desktop onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    unmount()
    render(<HowItWorksDialog desktop={false} onClose={vi.fn()} />)
    expect(screen.getByTestId('sheet-grabber')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: /how it works/i })).toBeInTheDocument()
  })
})
