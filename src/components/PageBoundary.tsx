import { logError } from '../lib/telemetry'
import { Component, type ReactNode } from 'react'

const RELOAD_KEY = 'mwg-chunk-reload'

function isChunkError(e: unknown) {
  const msg = String((e as Error)?.message ?? e)
  return /dynamically imported module|Importing a module script failed|Loading chunk|Failed to fetch|error loading dynamically/i.test(msg)
}

/** Na een nieuwe versie kunnen oude paginabestanden ontbreken: dan één keer automatisch herladen. */
export function reloadOnceForNewVersion() {
  const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
  if (Date.now() - last < 30_000) return false
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  window.location.reload()
  return true
}

type Props = { children: ReactNode }
type State = { error: unknown }

/**
 * Vangt fouten van één pagina op, zodat de rest van de app (en de menubalk)
 * blijft werken in plaats van een leeg scherm.
 */
export class PageBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error }
  }

  componentDidCatch(error: unknown) {
    console.error(error)
    if (isChunkError(error)) reloadOnceForNewVersion()
    else logError(`Pagina vastgelopen: ${(error as Error)?.message ?? String(error)}`, (error as Error)?.stack)
  }

  render() {
    if (!this.state.error) return this.props.children
    const chunk = isChunkError(this.state.error)
    return (
      <div className="card mt-6 p-6 text-center">
        <div className="mb-2 text-4xl">{chunk ? '🔄' : '😵'}</div>
        <p className="font-bold">{chunk ? 'Er is een nieuwe versie van de app' : 'Deze pagina kon niet worden geladen'}</p>
        <p className="mt-1 text-sm text-white/60">
          {chunk ? 'Herlaad de app om verder te gaan.' : 'Probeer het opnieuw. Lukt het niet, sluit de app dan helemaal af en open hem opnieuw.'}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <button className="rounded-full bg-orange-500 px-4 py-2 text-sm font-bold" onClick={() => window.location.reload()}>
            Opnieuw laden
          </button>
          <button className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold" onClick={() => window.location.assign('/')}>
            Naar home
          </button>
        </div>
      </div>
    )
  }
}
