import { useEffect, useState } from 'react'
import { Delete, LockKeyhole, ChevronLeft } from 'lucide-react'
import { supabase, rpc, errMsg } from '../lib/supabase'
import { useApp } from '../lib/app'
import type { Participant } from '../lib/types'
import { Avatar, ErrorBox, Spinner } from '../components/ui'
import { Backdrop } from '../components/Mountains'

type RosterRow = Pick<Participant, 'id' | 'slot' | 'name' | 'nickname' | 'avatar_path'>

export default function Login() {
  const { refreshMe } = useApp()
  const [roster, setRoster] = useState<RosterRow[] | null>(null)
  const [picked, setPicked] = useState<RosterRow | null>(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase.rpc('login_roster').then(({ data, error }) => {
      if (error) setError('Kan de deelnemerslijst niet laden. Controleer je internetverbinding.')
      else setRoster(data as RosterRow[])
    })
  }, [])

  async function submit(code: string) {
    if (!picked) return
    setBusy(true)
    setError(null)
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session) {
        const { error } = await supabase.auth.signInAnonymously()
        if (error) throw error
      }
      await rpc('claim_participant', { p_participant: picked.id, p_pin: code })
      await refreshMe()
    } catch (e) {
      setError(errMsg(e))
      setPin('')
    } finally {
      setBusy(false)
    }
  }

  const press = (d: string) => {
    if (busy) return
    const next = (pin + d).slice(0, 6)
    setPin(next)
  }

  return (
    <div className="relative min-h-dvh px-5 pb-10">
      <Backdrop />
      <div className="safe-top mx-auto max-w-md pt-10 text-center">
        <div className="mx-auto mb-3 grid h-20 w-20 place-items-center rounded-[1.75rem] bg-gradient-to-br from-ice-300 to-ice-500 text-4xl shadow-[0_10px_40px_rgba(108,194,234,.4)]">🏔️</div>
        <p className="text-xs font-bold uppercase tracking-[.3em] text-ice-300">Mayrhofen · Zillertal</p>
        <h1 className="h-display mt-1 text-4xl leading-tight">
          Winter Games <span className="text-orange-500">2027</span>
        </h1>
        <p className="mt-2 text-white/60">9 t/m 16 januari 2027</p>
      </div>

      <div className="mx-auto mt-8 max-w-md">
        <ErrorBox error={error} />
        {!picked ? (
          <div className="card p-4">
            <h2 className="mb-3 text-center font-bold">Wie ben jij?</h2>
            {!roster ? (
              <Spinner />
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {roster.map((p) => (
                  <button key={p.id} onClick={() => { setPicked(p); setError(null) }} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/5 p-2.5 transition hover:bg-white/10 active:scale-95">
                    <Avatar p={{ ...p, bio: null, is_admin: false, active: true }} size={52} />
                    <span className="w-full truncate text-xs font-semibold">{p.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="card animate-fade p-5">
            <button onClick={() => { setPicked(null); setPin(''); setError(null) }} className="mb-2 flex items-center gap-1 text-sm text-ice-300">
              <ChevronLeft size={16} /> Andere naam
            </button>
            <div className="flex flex-col items-center">
              <Avatar p={{ ...picked, bio: null, is_admin: false, active: true }} size={72} ring="ice" />
              <p className="mt-2 text-xl font-bold">Hoi {picked.name}!</p>
              <p className="flex items-center gap-1 text-sm text-white/60"><LockKeyhole size={14} /> Voer je persoonlijke pincode in</p>
              <div className="my-5 flex gap-3">
                {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
                  <span key={i} className={`h-4 w-4 rounded-full transition ${i < pin.length ? 'scale-110 bg-orange-500' : 'bg-white/20'}`} />
                ))}
              </div>
            </div>
            <div className="mx-auto grid max-w-xs grid-cols-3 gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button key={d} onClick={() => press(d)} className="h-16 rounded-2xl bg-white/10 text-2xl font-bold transition hover:bg-white/15 active:scale-95">{d}</button>
              ))}
              <button onClick={() => setPin(pin.slice(0, -1))} className="grid h-16 place-items-center rounded-2xl text-white/70" aria-label="Wissen"><Delete /></button>
              <button onClick={() => press('0')} className="h-16 rounded-2xl bg-white/10 text-2xl font-bold transition hover:bg-white/15 active:scale-95">0</button>
              <button onClick={() => submit(pin)} disabled={pin.length < 4 || busy} className="btn-primary h-16 text-lg">{busy ? '…' : 'OK'}</button>
            </div>
          </div>
        )}
        <p className="mt-6 text-center text-xs text-white/40">Pincode vergeten? Vraag de beheerder om een nieuwe.</p>
      </div>
    </div>
  )
}
