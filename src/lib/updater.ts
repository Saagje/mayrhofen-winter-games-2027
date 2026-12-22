import { registerSW } from 'virtual:pwa-register'

/**
 * Houdt de app automatisch up-to-date, ook als hij als app op het beginscherm
 * staat en alleen vanuit de achtergrond terugkomt (iOS laadt dan niet opnieuw).
 *
 * - Bij openen, bij terugkeren naar de app en elke 15 minuten: kijk of er een nieuwe versie is.
 * - Nieuwe versie klaar? Meteen laden, tenzij iemand iets aan het invullen is.
 *   Dan wachten we tot de app naar de achtergrond gaat of men naar een andere pagina gaat.
 */
let pending = false
let apply: ((reload?: boolean) => Promise<void>) | null = null
let reg: ServiceWorkerRegistration | undefined

function busyTyping() {
  const a = document.activeElement as HTMLElement | null
  if (a && (a.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName))) return true
  // Ingevulde tekstvelden of open dialoog: niet wegklikken.
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'textarea, input:not([type]), input[type=text], input[type=number], input[type=search], input[type=tel], input[type=url], input[type=email]',
  )
  for (const f of fields) if (f.value.trim() && f.value !== f.defaultValue) return true
  return !!document.querySelector('dialog[open], [role=dialog]')
}

function applyNow() {
  if (!pending || !apply) return
  pending = false
  void apply(true)
}

/** Aanroepen bij paginawissel: dan gaat er toch niets verloren. */
export function applyUpdateIfPending() {
  if (pending) applyNow()
}

function check() {
  if (!navigator.onLine) return
  reg?.update().catch(() => {})
}

export function startUpdater() {
  if (!('serviceWorker' in navigator)) return
  apply = registerSW({
    immediate: true,
    onNeedRefresh() {
      pending = true
      if (document.visibilityState === 'hidden' || !busyTyping()) applyNow()
    },
    onRegisteredSW(_url, r) {
      reg = r
      check()
      setInterval(check, 15 * 60 * 1000)
    },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') applyNow()
    else if (pending && !busyTyping()) applyNow()
    else check()
  })
  window.addEventListener('focus', check)
  window.addEventListener('pageshow', check)
}
