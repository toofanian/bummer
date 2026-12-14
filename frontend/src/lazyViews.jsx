/* eslint-disable react-refresh/only-export-components */
// Code splitting (#232): views that aren't on the first screen load as their
// own chunks, so the first load parses less JavaScript. Each one carries its
// own Suspense boundary, so only its slot waits, never the whole app, and
// prefetchViews() warms every chunk once the app is idle, so by the time the
// user taps a tab its code is usually already there.
import { lazy, Suspense } from 'react'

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
  const load = () => (promise ??= loader())
  const Lazy = lazy(load)
  function LazyView(props) {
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
export const AlbumTable = lazyView(() => import('./components/AlbumTable'))
export const ArtistsView = lazyView(() => import('./components/ArtistsView'))
export const LabelsView = lazyView(() => import('./components/LabelsView'))
export const CollectionsPane = lazyView(() => import('./components/CollectionsPane'))
export const BuiltInBins = lazyView(() => import('./components/BuiltInBins'))
export const BinPage = lazyView(() => import('./components/BinPage'))
export const FolderManagerPage = lazyView(() => import('./components/FolderManagerPage'))
export const DigestView = lazyView(() => import('./components/DigestView'))
export const SettingsPage = lazyView(() => import('./components/SettingsPage'))
export const OnboardingWizard = lazyView(() => import('./components/OnboardingWizard'))
export const SignupScreen = lazyView(() => import('./components/SignupScreen'))

// Overlays and panes: nothing while the chunk loads.
export const SearchOverlay = lazyView(() => import('./components/SearchOverlay'), null)
export const CollectionPicker = lazyView(() => import('./components/CollectionPicker'), null)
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
