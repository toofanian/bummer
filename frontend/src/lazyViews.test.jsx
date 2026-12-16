import { describe, it, expect } from 'vitest'
import { useState } from 'react'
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

  // #314: a view opened while its code was still loading kept rendering
  // through React.lazy until the next render, then switched to the loaded
  // component directly: a different element, so React rebuilt it and its
  // state was lost (Settings' "Export failed." vanished).
  it('keeps a view opened while loading mounted once its code arrives', async () => {
    let resolve
    function Counter() {
      const [n, setN] = useState(0)
      return <button onClick={() => setN(n + 1)}>count {n}</button>
    }
    const View = lazyView(() => new Promise(r => { resolve = r }), <p>loading</p>)
    const { rerender } = render(<View />)
    await act(async () => { resolve({ default: Counter }) })
    await act(async () => { screen.getByRole('button').click() })
    expect(screen.getByRole('button').textContent).toBe('count 1')
    rerender(<View x={1} />)
    expect(screen.getByRole('button').textContent).toBe('count 1')
  })
})
