import { useEffect, useState } from 'react'
import { onOutboxChange, pendingCount, startOutbox } from '../lib/offline'
import { toast } from './ui'

let started = false

/** Balkje bovenaan als er geen bereik is of als er nog dingen wachten om verstuurd te worden. */
export function OfflineBar() {
  const [online, setOnline] = useState(navigator.onLine)
  const [pending, setPending] = useState(pendingCount())
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    const un = onOutboxChange(setPending)
    if (!started) {
      started = true
      startOutbox((sent, failed) => {
        if (sent) toast(`📶 Weer bereik: ${sent} ${sent === 1 ? 'actie' : 'acties'} verstuurd`)
        if (failed.length) toast(`${failed.length} ${failed.length === 1 ? 'actie kon' : 'acties konden'} niet worden verstuurd: ${failed[0]}`, 'err')
      })
    }
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
      un()
    }
  }, [])
  if (online && pending === 0) return null
  return (
    <div className="fixed inset-x-0 z-50 flex justify-center px-4" style={{ top: 'calc(env(safe-area-inset-top) + 0.5rem)' }}>
      <div className="rounded-full bg-navy-700/95 px-4 py-1.5 text-xs font-semibold text-ice-100 shadow-lg ring-1 ring-white/15 backdrop-blur">
        {online ? `⏳ ${pending} ${pending === 1 ? 'actie wordt' : 'acties worden'} verstuurd…` : `📵 Geen bereik${pending ? ` · ${pending} ${pending === 1 ? 'actie wacht' : 'acties wachten'}` : ''} · wat je invult wordt later verstuurd`}
      </div>
    </div>
  )
}
