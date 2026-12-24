import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { PageBoundary, reloadOnceForNewVersion } from './components/PageBoundary'
import { startUpdater } from './lib/updater'
import { startErrorLogging } from './lib/telemetry'

// Bij openen altijd bovenaan beginnen (iOS herstelt anders de oude scrollpositie).
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

// Oude paginabestanden weg na een update? Dan één keer herladen.
window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnceForNewVersion()) e.preventDefault()
})

// Nieuwe versie automatisch ophalen (ook bij terugkeren naar de app).
startUpdater()
startErrorLogging()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PageBoundary>
      <App />
    </PageBoundary>
  </StrictMode>,
)
