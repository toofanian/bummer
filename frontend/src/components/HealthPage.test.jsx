import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HealthPage from './HealthPage'
import { demoHealth, demoPerson } from '../demo/usageDemo'

const NOW = Date.parse('2026-12-31T12:00:00Z')
const SESSION = { access_token: 'owner' }

function answer(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body), clone() { return this } })
}

function mockBackend({ fail = false } = {}) {
  globalThis.fetch = vi.fn(url => {
    const href = String(url)
    if (fail) return answer({ detail: 'nope', code: 'server_error' }, 500)
    const person = href.match(/\/admin\/health\/people\/([^/?]+)/)
    if (person) return answer(demoPerson(person[1], NOW))
    const days = Number(new URL(href, 'http://x').searchParams.get('days'))
    return answer(demoHealth(days, NOW))
  })
}

function requested() {
  return globalThis.fetch.mock.calls.map(([url]) => String(url).replace(/^.*?(\/admin)/, '$1'))
}

describe('HealthPage', () => {
  beforeEach(() => mockBackend())
  afterEach(() => vi.restoreAllMocks())

  it('shows people, setup, problems, speed and use for the last 7 days', async () => {
    render(<HealthPage session={SESSION} onClose={() => {}} />)
    const active = await screen.findByTestId('health-active')
    const data = demoHealth(7, NOW)
    expect(within(active).getByText('Active today').previousSibling).toHaveTextContent(data.active.day.toLocaleString())
    expect(requested()).toEqual(['/admin/health?days=7'])

    const setup = screen.getByTestId('health-setup')
    expect(within(setup).getByText('Signed up')).toBeInTheDocument()
    expect(within(setup).getByText('Connected Spotify')).toBeInTheDocument()
    expect(within(setup).getByText('Create the app')).toBeInTheDocument()

    const problems = screen.getByTestId('health-problems')
    expect(within(problems).getByText('Spotify needs reconnecting')).toBeInTheDocument()
    expect(within(problems).getByText('App crash (TypeError)')).toBeInTheDocument()

    expect(within(screen.getByTestId('health-speed')).getByText('POST /library/sync')).toBeInTheDocument()
    expect(within(screen.getByTestId('health-features')).getByText('Tag an album')).toBeInTheDocument()
    expect(within(screen.getByTestId('health-screens')).getByText('Album page')).toBeInTheDocument()
    expect(screen.getAllByTestId('health-day')).toHaveLength(30)
  })

  it('switches the period', async () => {
    const user = userEvent.setup()
    render(<HealthPage session={SESSION} onClose={() => {}} />)
    await screen.findByTestId('health-active')
    await user.click(screen.getByRole('radio', { name: '30 days' }))
    await waitFor(() => expect(requested()).toContain('/admin/health?days=30'))
    expect(screen.getByRole('radio', { name: '30 days' })).toHaveAttribute('aria-checked', 'true')
  })

  it("opens one person's recent path", async () => {
    const user = userEvent.setup()
    render(<HealthPage session={SESSION} onClose={() => {}} />)
    const people = await screen.findByTestId('health-people')
    const [first] = within(people).getAllByRole('button')
    await user.click(first)
    const path = await screen.findByTestId('health-path')
    expect(requested().some(u => u.startsWith('/admin/health/people/de11'))).toBe(true)
    expect(within(path).getAllByTestId('health-step').length).toBeGreaterThan(5)
    expect(within(path).getAllByText('Spotify not responding').length).toBeGreaterThan(0)
    await user.click(within(path).getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('health-path')).not.toBeInTheDocument()
  })

  it('shows a retry when it cannot load', async () => {
    mockBackend({ fail: true })
    render(<HealthPage session={SESSION} onClose={() => {}} />)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    mockBackend()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('health-active')).toBeInTheDocument()
  })

  it('goes back', async () => {
    const onClose = vi.fn()
    render(<HealthPage session={SESSION} onClose={onClose} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Back' }))
    expect(onClose).toHaveBeenCalled()
  })
})
