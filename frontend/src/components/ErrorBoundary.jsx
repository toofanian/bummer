import { Component } from 'react'
import { recordCrash } from '../lib/usage'

const ALBUMS_CACHE_KEY = 'bsi_albums_cache'
const defaultReload = () => window.location.reload()

/**
 * Last line of defence: a render crash anywhere below shows a recover screen
 * instead of a blank page. "Clear saved data" drops the cached library, in
 * case a bad cache entry is what keeps crashing the render.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    recordCrash(error, 'render')
    console.error('Render crash caught by ErrorBoundary:', error, info?.componentStack)
  }

  reload = () => (this.props.onReload ?? defaultReload)()

  clearAndReload = () => {
    try { localStorage.removeItem(ALBUMS_CACHE_KEY) } catch { /* storage blocked */ }
    this.reload()
  }

  render() {
    if (!this.state.error) return this.props.children
    const button = 'h-11 px-5 border-none rounded-lg text-[15px] font-semibold cursor-pointer transition-opacity duration-150'
    return (
      <div role="alert" className="flex flex-col items-center justify-center text-center gap-3 px-6 min-h-dvh bg-bg">
        <h2 className="font-display font-normal text-[22px] tracking-[0.03em] uppercase text-text">Something went wrong</h2>
        <p className="max-w-xs text-sm text-text-dim">
          Bummer hit a snag drawing this screen. Reloading usually fixes it. Your tags and folders are safe.
        </p>
        <div className="flex items-center gap-3 mt-2">
          <button type="button" onClick={this.reload} className={`${button} bg-accent text-on-accent hover:bg-accent hover:opacity-90`}>
            Reload
          </button>
          <button type="button" onClick={this.clearAndReload} className={`${button} bg-transparent text-text-dim hover:bg-transparent hover:text-text`}>
            Clear saved data
          </button>
        </div>
      </div>
    )
  }
}
