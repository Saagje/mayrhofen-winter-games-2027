import { useEffect, useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { disablePush, enablePush, pushState, type PushState } from '../lib/push'
import { errMsg } from '../lib/supabase'
import { toast } from './ui'

/** Kaart om pushmeldingen aan of uit te zetten. `compact` toont alleen iets als ze nog uit staan. */
export function PushToggle({ compact }: { compact?: boolean }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    pushState().then(setState).catch(() => setState('unsupported'))
  }, [])
  if (!state || state === 'unsupported') return null
  if (compact && (state === 'on' || state === 'denied' || localStorage.getItem('mwg-push-dismissed'))) return null

  async function toggle() {
    setBusy(true)
    try {
      const s = state === 'on' ? await disablePush() : await enablePush()
      setState(s)
      if (s === 'on') toast('Meldingen staan aan 🔔')
      if (s === 'denied') toast('Meldingen zijn geblokkeerd in je instellingen', 'err')
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  if (state === 'ios-install')
    return (
      <div className="card mb-4 flex gap-3 p-4 text-sm">
        <Bell className="shrink-0 text-ice-300" />
        <div>
          <p className="font-semibold">Meldingen op je iPhone?</p>
          <p className="text-white/70">Zet de app eerst op je beginscherm (Safari → deelknop → “Zet op beginscherm”) en open hem vanaf daar. Dan kun je hier meldingen aanzetten.</p>
          {compact && <button className="mt-1 text-xs text-white/50" onClick={() => { localStorage.setItem('mwg-push-dismissed', '1'); setState('on') }}>Niet meer tonen</button>}
        </div>
      </div>
    )

  return (
    <div className="card mb-4 flex items-center gap-3 p-4">
      {state === 'on' ? <Bell className="text-orange-400" /> : <BellOff className="text-ice-300" />}
      <div className="flex-1 text-sm">
        <p className="font-semibold">Pushmeldingen</p>
        <p className="text-white/60">{state === 'on' ? 'Aan op dit toestel' : state === 'denied' ? 'Geblokkeerd: zet ze aan in de instellingen van je telefoon' : 'Stemrondes, ochtendvragen, duels, boetes en meer'}</p>
        {compact && <button className="mt-1 text-xs text-white/50" onClick={() => { localStorage.setItem('mwg-push-dismissed', '1'); setState('on') }}>Niet nu</button>}
      </div>
      {state !== 'denied' && <button disabled={busy} onClick={toggle} className={`btn btn-sm ${state === 'on' ? 'bg-white/10' : 'bg-orange-500'}`}>{state === 'on' ? 'Uitzetten' : 'Aanzetten'}</button>}
    </div>
  )
}
