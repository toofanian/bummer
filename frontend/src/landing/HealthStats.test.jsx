import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LandingPage from '../LandingPage.jsx'
import HealthStats from './HealthStats.jsx'
import { fetchHealth } from './fetchHealth.js'
import { demoHealth } from './healthDemo.js'
import { pageFor } from './pageFor.js'

const NOW = Date.parse('2026-12-31T12:00:00Z')

function answer(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

function mockBackend({ fail = false, body } = {}) {
  globalThis.fetch = vi.fn(url => {
    if (fail) return answer({ detail: 'unavailable' }, 503)
    const days = Number(new URL(String(url), 'http://x').searchParams.get('days'))
    return answer(body ?? demoHealth(days, NOW))
  })
}

const requested = () => globalThis.fetch.mock.calls.map(([url]) => String(url).replace(/^.*?(\/public)/, '$1'))

describe('Public health page (#508)', () => {
  beforeEach(() => mockBackend())
  afterEach(() => vi.restoreAllMocks())

  it('lives at /health on the landing site', () => {
    expect(pageFor('/health')).toBe('health')
    expect(pageFor('/health/')).toBe('health')
  })

  it('shows people, setup, problems, speed, features and screens for the last 7 days', async () => {
    render(<LandingPage page="health" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Health' })).toBeInTheDocument()
    const active = await screen.findByTestId('health-active')
    const data = demoHealth(7, NOW)
    expect(within(active).getByText('Active today').previousSibling).toHaveTextContent(data.active.day.toLocaleString())
    expect(requested()).toEqual(['/public/health?days=7'])

    const setup = screen.getByTestId('health-setup')
    expect(within(setup).getByText('Signed up')).toBeInTheDocument()
    expect(within(setup).getByText('Create the app')).toBeInTheDocument()
    expect(within(screen.getByTestId('health-problems')).getByText('Spotify needs reconnecting')).toBeInTheDocument()
    expect(within(screen.getByTestId('health-speed')).getByText('POST /library/sync')).toBeInTheDocument()
    expect(within(screen.getByTestId('health-features')).getByText('Tag an album')).toBeInTheDocument()
    expect(within(screen.getByTestId('health-screens')).getByText('Album page')).toBeInTheDocument()
    expect(screen.getAllByTestId('health-day')).toHaveLength(30)
  })

  it('needs no sign-in and sends no credentials', async () => {
    render(<HealthStats />)
    await screen.findByTestId('health-active')
    const [, options] = globalThis.fetch.mock.calls[0]
    expect(options?.headers?.Authorization).toBeUndefined()
  })

  it('shows hidden small counts as <5', async () => {
    const body = demoHealth(7, NOW)
    body.active.day = null
    body.connections.rate_limited_people = null
    mockBackend({ body })
    render(<HealthStats />)
    const active = await screen.findByTestId('health-active')
    expect(within(active).getByText('Active today').previousSibling).toHaveTextContent('<5')
    const problems = screen.getByTestId('health-problems')
    expect(within(problems).getByText("Hit Spotify's rate limit").previousSibling).toHaveTextContent('<5')
  })

  it('has no per-person list', async () => {
    render(<HealthStats />)
    await screen.findByTestId('health-active')
    expect(screen.queryByTestId('health-people')).toBeNull()
    expect(screen.queryByRole('button', { name: /de11/ })).toBeNull()
  })

  it('switches the period', async () => {
    const user = userEvent.setup()
    render(<HealthStats />)
    await screen.findByTestId('health-active')
    await user.click(screen.getByRole('radio', { name: '30 days' }))
    await waitFor(() => expect(requested()).toContain('/public/health?days=30'))
    expect(screen.getByRole('radio', { name: '30 days' })).toHaveAttribute('aria-checked', 'true')
  })

  it('says so when the numbers are unavailable', async () => {
    mockBackend({ fail: true })
    render(<HealthStats />)
    expect(await screen.findByText(/aren.t available/i)).toBeInTheDocument()
  })

  it('asks the public endpoint', async () => {
    const fetchFn = vi.fn(() => answer({ days: 1 }))
    await fetchHealth(1, { apiBase: '/api/', fetchFn })
    expect(fetchFn).toHaveBeenCalledWith('/api/public/health?days=1')
  })

  it('is linked from the landing page footer', () => {
    render(<LandingPage />)
    const footer = screen.getByRole('navigation', { name: /links/i })
    expect(within(footer).getByRole('link', { name: 'Health' })).toHaveAttribute('href', '/health')
  })
})
