import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Same self-hosted fonts as the app (#263, #368).
import '@fontsource/anton/400.css'
import '@fontsource/barlow-semi-condensed/800.css'
import '@fontsource/archivo/400.css'
import '@fontsource/archivo/600.css'
import '@fontsource/archivo-narrow/600.css'
import '@fontsource/archivo-narrow/700.css'
import './landing.css'
import LandingPage from './LandingPage.jsx'
import { LegalPage } from './landing/LegalPage.jsx'
import { pageFor } from './landing/pageFor.js'

const page = pageFor(window.location.pathname)

createRoot(document.getElementById('landing-root')).render(
  <StrictMode>
    {page === 'home' || page === 'releases' ? <LandingPage page={page} /> : <LegalPage page={page} />}
  </StrictMode>,
)
