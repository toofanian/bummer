/* eslint-disable react-refresh/only-export-components */
// Code splitting (#232): views that aren't on the first screen load as their
// own chunks, so the first load parses less JavaScript. Each one carries its
// own Suspense boundary, so only its slot waits, never the whole app, and
// prefetchViews() warms every chunk once the app is idle, so by the time the
// user taps a tab its code is usually already there.
import { lazy, Suspense, useState } from 'react'

const views = []

function Spinner() {
  return (
    <div data-testid="view-loading" className="flex items-center justify-center py-16">
      <div className="w-7 h-7 border-[2.5px] border-border border-t-accent rounded-full animate-spin" />
    </div>
  )
}

export function lazyView(loader, fallback = <Spinner />) {
  let promise = null
  // The loaded component, once its chunk is in. Rendered directly from then
  // on: React.lazy suspends on its first render even when the chunk has
  // already arrived, which showed the fallback for a frame the first time a
  // tab opened (#295).
  let Loaded = null
  const load = () => (promise ??= loader().then(mod => {
    Loaded = mod.default
    return mod
  }))
  const Lazy = lazy(load)
  function LazyView(props) {
    // Decided once per mount: a view first rendered through React.lazy stays
    // on that path, or the switch to <Loaded> would rebuild it and drop its
    // state (#314).
    const [direct] = useState(() => Loaded !== null)
    if (direct) return <Loaded {...props} />
    return (
      <Suspense fallback={fallback}>
        <Lazy {...props} />
      </Suspense>
    )
  }
  LazyView.preload = load
  views.push(LazyView)
  return LazyView
}

// Main views: a spinner while the chunk loads.
export const ArtistPage = lazyView(() => import('./components/ArtistPage'))
export const LabelPage = lazyView(() => import('./components/LabelPage'))
export const FolderManagerPage = lazyView(() => import('./components/FolderManagerPage'))
export const TagsPage = lazyView(() => import('./components/tags/TagsPage'))
export const DigestView = lazyView(() => import('./components/DigestView'))
export const SettingsPage = lazyView(() => import('./components/SettingsPage'))
export const OnboardingWizard = lazyView(() => import('./components/OnboardingWizard'))
export const SignupScreen = lazyView(() => import('./components/SignupScreen'))

// Overlays and panes: nothing while the chunk loads.
export const FullScreenNowPlaying = lazyView(() => import('./components/FullScreenNowPlaying'), null)
export const NowPlayingPane = lazyView(() => import('./components/NowPlayingPane'), null)

/** Load every view chunk in the background, once the browser is idle. */
export function prefetchViews() {
  const run = () => views.forEach(v => v.preload().catch(() => {}))
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    window.requestIdleCallback(run, { timeout: 3000 })
  } else {
    setTimeout(run, 1500)
  }
}
