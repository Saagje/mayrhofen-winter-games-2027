import { supabase } from './supabase'

/** Pad zonder id's, zodat bezoeken per onderdeel optellen (/profiel/abc → /profiel). */
export function pageKey(path: string) {
  const first = path.split('/').filter(Boolean)[0]
  return '/' + (first ?? '')
}

let lastPage = ''
export function logPageView(path: string) {
  const key = pageKey(path)
  if (key === lastPage) return
  lastPage = key
  void supabase.rpc('log_page_view', { p_page: key }).then(() => {}, () => {})
}

let sent = 0
export function logError(message: string, detail?: string) {
  if (sent >= 10) return // per sessie
  sent++
  void supabase
    .rpc('log_client_error', { p_page: location.pathname, p_message: message.slice(0, 500), p_detail: (detail ?? '').slice(0, 3000), p_agent: navigator.userAgent })
    .then(() => {}, () => {})
}

export function startErrorLogging() {
  window.addEventListener('error', (e) => {
    if (!e.message) return // resourcefouten (bijv. plaatjes) negeren
    logError(e.message, e.error?.stack ?? `${e.filename}:${e.lineno}`)
  })
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: string; stack?: string } | undefined
    const msg = r?.message ?? String(e.reason)
    // Netwerkonderbrekingen zijn geen fouten in de app.
    if (/Failed to fetch|NetworkError|Load failed|AbortError/i.test(msg)) return
    logError(msg, r?.stack)
  })
}
