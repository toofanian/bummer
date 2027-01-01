// First, before any module reads storage: on beta, put the real account back
// if the tab was closed in the demo (#418).
import './demo/boot'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Self-hosted fonts for the app style (#263): Anton for display headings,
// Archivo for body text, Archivo Narrow for small uppercase labels.
import '@fontsource/anton/400.css'
import '@fontsource/barlow-semi-condensed/800.css'
import '@fontsource/archivo/400.css'
import '@fontsource/archivo/500.css'
import '@fontsource/archivo/600.css'
import '@fontsource/archivo/700.css'
import '@fontsource/archivo-narrow/500.css'
import '@fontsource/archivo-narrow/600.css'
import '@fontsource/archivo-narrow/700.css'
import './tailwind.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary'
import { activateDemo, demoActive } from './demo/install'
import { enablePressFeedback } from './lib/pressFeedback'
import { enableKeyboardDrop } from './lib/dropKeyboard'
import { listenForInstallPrompt } from './lib/installPrompt'

// Demo mode (preview deploys only): answer API calls from seeded fake data.
if (__DEMO_MODE__ && demoActive()) activateDemo()

enablePressFeedback()
// Phone: a finger scroll anywhere puts the keyboard away (#557).
enableKeyboardDrop()
// Catch the browser's install prompt now; Settings offers it later (#373).
listenForInstallPrompt()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
