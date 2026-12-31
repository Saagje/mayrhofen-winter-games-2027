import { useRef, useState } from 'react'
import { Beer, Undo2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import { queuePhoto, sendOrQueue } from '../lib/offline'
import type { Drink, DrinkKind } from '../lib/types'
import { Avatar, PageHeader, Spinner, Tabs, medalFor, toast } from '../components/ui'
import { formatDay, viennaDate } from '../lib/time'

export const DRINKS: { kind: DrinkKind; emoji: string; label: string }[] = [
  { kind: 'bier', emoji: '🍺', label: 'Bier' },
  { kind: 'steltz', emoji: '🍻', label: 'Steltz' },
  { kind: 'shot', emoji: '🥃', label: 'Shot / Jägerbomb' },
  { kind: 'wijn', emoji: '🍷', label: 'Wijn / Glühwein' },
  { kind: 'cocktail', emoji: '🍹', label: 'Cocktail' },
  { kind: 'overig', emoji: '🥤', label: 'Overig' },
]
export const drinkEmoji = (k: string) => DRINKS.find((d) => d.kind === k)?.emoji ?? '🥤'

/** Een avond loopt tot 06:00 de volgende ochtend (Oostenrijkse tijd). */
export const currentNight = () => viennaDate(new Date(Date.now() - 6 * 3600_000))

export default function Drinks() {
  const { meId, participants, today } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const pendingKind = useRef<DrinkKind | null>(null)
  const [tab, setTab] = useState<'avond' | 'week'>('avond')
  const [busy, setBusy] = useState(false)
  const night = currentNight()
  const data = useLive(['drinks'], async () => (await q(supabase.from('drinks').select('*').order('created_at'))) as Drink[])
  if (!data.data) return <Spinner />
  const all = data.data
  const scope = tab === 'avond' ? all.filter((d) => d.night === night) : all
  const mineTonight = all.filter((d) => d.participant_id === meId && d.night === night)

  // Drankje kiezen opent direct de camera: zonder foto telt het niet.
  function add(kind: DrinkKind) {
    if (!meId || busy) return
    pendingKind.current = kind
    fileRef.current?.click()
  }
  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    const kind = pendingKind.current
    if (!file || !kind || !meId) return
    setBusy(true)
    try {
      await queuePhoto(file, meId, today, null, `${drinkEmoji(kind)} Proost!`)
      const res = await sendOrQueue({ type: 'insert', table: 'drinks', row: { id: crypto.randomUUID(), participant_id: meId, kind, created_at: new Date().toISOString() } })
      toast(res === 'queued' ? `${drinkEmoji(kind)} Bewaard, wordt verstuurd zodra je bereik hebt` : `${drinkEmoji(kind)} Proost!`)
    } catch (e) {
      return toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
    data.reload()
  }
  async function undo() {
    const last = mineTonight[mineTonight.length - 1]
    if (!last) return
    const r = await supabase.from('drinks').delete().eq('id', last.id)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Laatste drankje weggehaald')
    data.reload()
  }

  const board = participants
    .filter((p) => p.active)
    .map((p) => {
      const mine = scope.filter((d) => d.participant_id === p.id)
      return { p, n: mine.length, by: DRINKS.map((x) => ({ ...x, n: mine.filter((d) => d.kind === x.kind).length })).filter((x) => x.n) }
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
  const rankOf = (n: number) => 1 + board.filter((x) => x.n > n).length
  const nights = [...new Set(all.map((d) => d.night))].sort()
  const kingPerNight = nights.map((n) => {
    const counts = new Map<string, number>()
    all.filter((d) => d.night === n).forEach((d) => counts.set(d.participant_id, (counts.get(d.participant_id) ?? 0) + 1))
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
    return { night: n, pid: best[0], n: best[1] }
  })

  return (
    <div>
      <PageHeader title="Drankjesteller" subtitle="Tel je drankjes, proost!" icon={<Beer className="text-ice-300" />} />
      <div className="card mb-4 p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm text-white/70">Jij vanavond: <b className="h-display text-2xl text-orange-400">{mineTonight.length}</b> {mineTonight.length > 0 && <span>{mineTonight.map((d) => drinkEmoji(d.kind)).join('')}</span>}</p>
          {mineTonight.length > 0 && <button onClick={undo} className="btn btn-sm bg-white/10"><Undo2 size={14} /> Oeps</button>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {DRINKS.map((d) => (
            <button key={d.kind} onClick={() => add(d.kind)} disabled={busy} className="flex flex-col items-center gap-1 rounded-2xl bg-white/5 py-3 transition active:scale-90 active:bg-orange-500/30">
              <span className="text-3xl">{d.emoji}</span>
              <span className="text-[10px] leading-tight text-white/60">{d.label}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-[11px] text-white/40">📸 Kies je drankje en maak er direct een foto van, anders telt hij niet. Per ongeluk getikt? Gebruik "Oeps".</p>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPhoto} />
      </div>

      <Tabs value={tab} onChange={setTab} options={[{ value: 'avond', label: 'Vanavond' }, { value: 'week', label: 'Hele week' }]} />
      {board.length === 0 ? (
        <p className="card p-4 text-center text-sm text-white/50">{tab === 'avond' ? 'Nog niemand heeft vanavond iets gedronken. Echt niet?' : 'Nog geen drankjes geteld.'}</p>
      ) : (
        <div className="card divide-y divide-white/5">
          {board.map(({ p, n, by }) => (
            <div key={p.id} className="flex items-center gap-3 px-4 py-3">
              <span className="w-6 text-center">{medalFor(rankOf(n)) ?? rankOf(n)}</span>
              <Avatar p={p} size={32} />
              <div className="flex-1">
                <p className="font-semibold">{p.name}</p>
                <p className="text-xs text-white/50">{by.map((x) => `${x.emoji} ${x.n}`).join('  ')}</p>
              </div>
              <span className="h-display text-xl">{n}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'week' && kingPerNight.length > 0 && (
        <div className="card mt-4 p-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ice-300">Drankkoning per avond</p>
          {kingPerNight.map((k) => (
            <p key={k.night} className="flex items-center gap-2 py-1 text-sm"><span className="w-28 text-white/60">{formatDay(k.night)}</span><Avatar p={participants.find((p) => p.id === k.pid)} size={22} /> {participants.find((p) => p.id === k.pid)?.name} <span className="ml-auto">{k.n}</span></p>
          ))}
        </div>
      )}
      <p className="mt-4 px-1 text-xs text-white/50">Puur voor de lol: drankjes tellen niet mee voor het klassement. Een avond loopt tot 06:00 uur. Drink met mate! 😉</p>
    </div>
  )
}
