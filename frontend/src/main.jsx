/* global __DEMO_MODE__ */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './tailwind.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary'
import { activateDemo, demoActive } from './demo/install'

// Demo mode (preview deploys only): answer API calls from seeded fake data.
if (__DEMO_MODE__ && demoActive()) activateDemo()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
