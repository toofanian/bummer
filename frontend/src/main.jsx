/* global __DEMO_MODE__ */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './tailwind.css'
import App from './App.jsx'
import { activateDemo, demoActive } from './demo/install'
import { guardStandaloneOverscroll } from './lib/overscrollGuard'

// Demo mode (preview deploys only): answer API calls from seeded fake data.
if (__DEMO_MODE__ && demoActive()) activateDemo()

// Home-screen app: stop the whole page rubber-banding on iOS (#204).
guardStandaloneOverscroll()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
