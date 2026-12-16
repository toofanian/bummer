import { describe, it, expect } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { lazyView } from './lazyViews'

// A view whose code has already loaded renders straight away, with no
// fallback frame in between (#295: the first open of a tab flashed).
describe('lazyView (#295)', () => {
  it('renders a preloaded view on the first render, without the fallback', async () => {
    const View = lazyView(() => Promise.resolve({ default: ({ label }) => <p>{label}</p> }), <p>loading</p>)
    await act(() => View.preload())
    render(<View label="ready" />)
    expect(screen.getByText('ready')).toBeInTheDocument()
    expect(screen.queryByText('loading')).not.toBeInTheDocument()
  })

  it('still shows the fallback while the code is loading', async () => {
    let resolve
    const View = lazyView(() => new Promise(r => { resolve = r }), <p>loading</p>)
    render(<View label="ready" />)
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(async () => { resolve({ default: ({ label }) => <p>{label}</p> }) })
    expect(await screen.findByText('ready')).toBeInTheDocument()
  })
})
