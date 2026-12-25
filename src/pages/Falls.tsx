import { useState } from 'react'
import { Undo2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import { Avatar, PageHeader, Spinner, Tabs, medalFor, toast } from '../components/ui'
import { formatDay } from '../lib/time'

export type Fall = { id: string; participant_id: string; kind: 'gewoon' | 'spectaculair' | 'lift'; day: string; created_at: string }

export const FALLS = [
  { kind: 'gewoon', emoji: '🤸', label: 'Gevallen' },
  { kind: 'spectaculair', emoji: '💥', label: 'Spectaculair!' },
  { kind: 'lift', emoji: '🚡', label: 'Bij de lift' },
] as const
export const fallEmoji = (k: string) => FALLS.find((f) => f.kind === k)?.emoji ?? '🤸'

export default function Falls() {
  const { meId, participants, today } = useApp()
  const [tab, setTab] = useState<'vandaag' | 'week'>('vandaag')
  const [busy, setBusy] = useState(false)
  const data = useLive(['falls'], async () => (await q(supabase.from('falls').select('*').order('created_at'))) as Fall[])
  if (!data.data) return <Spinner />
  const all = data.data
  const scope = tab === 'vandaag' ? all.filter((f) => f.day === today) : all
  const mineToday = all.filter((f) => f.participant_id === meId && f.day === today)

  async function add(kind: Fall['kind']) {
    if (!meId || busy) return
    setBusy(true)
    const r = await supabase.from('falls').insert({ participant_id: meId, kind })
    setBusy(false)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast(kind === 'spectaculair' ? '💥 Wat een klapper! Staat in de feed.' : kind === 'lift' ? '🚡 Klassieker!' : '🤸 Au! Genoteerd.')
    data.reload()
  }
  async function undo() {
    const last = mineToday[mineToday.length - 1]
    if (!last) return
    const r = await supabase.from('falls').delete().eq('id', last.id)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Laatste val weggehaald')
    data.reload()
  }

  const board = participants
    .filter((p) => p.active)
    .map((p) => {
      const mine = scope.filter((f) => f.participant_id === p.id)
      return { p, n: mine.length, by: FALLS.map((x) => ({ ...x, n: mine.filter((f) => f.kind === x.kind).length })).filter((x) => x.n) }
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
  const rankOf = (n: number) => 1 + board.filter((x) => x.n > n).length
  const days = [...new Set(all.map((f) => f.day))].sort()
  const kingPerDay = days.map((d) => {
    const counts = new Map<string, number>()
    all.filter((f) => f.day === d).forEach((f) => counts.set(f.participant_id, (counts.get(f.participant_id) ?? 0) + 1))
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
    return { day: d, pid: best[0], n: best[1] }
  })

  return (
    <div>
      <PageHeader title="Valmeter" subtitle="Wie gaat het vaakst onderuit?" icon={<span className="text-3xl">🤸</span>} />
      <div className="card mb-4 p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm text-white/70">Jij vandaag: <b className="h-display text-2xl text-orange-400">{mineToday.length}</b> {mineToday.length > 0 && <span>{mineToday.map((f) => fallEmoji(f.kind)).join('')}</span>}</p>
          {mineToday.length > 0 && <button onClick={undo} className="btn btn-sm bg-white/10"><Undo2 size={14} /> Oeps</button>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {FALLS.map((f) => (
            <button key={f.kind} onClick={() => add(f.kind)} disabled={busy} className="flex flex-col items-center gap-1 rounded-2xl bg-white/5 py-4 transition active:scale-90 active:bg-orange-500/30">
              <span className="text-4xl">{f.emoji}</span>
              <span className="text-xs leading-tight text-white/70">{f.label}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-[11px] text-white/40">Wees eerlijk! Een spectaculaire val komt in de feed.</p>
      </div>

      <Tabs value={tab} onChange={setTab} options={[{ value: 'vandaag', label: 'Vandaag' }, { value: 'week', label: 'Hele week' }]} />
      {board.length === 0 ? (
        <p className="card p-4 text-center text-sm text-white/50">{tab === 'vandaag' ? 'Nog niemand gevallen vandaag. Knap!' : 'Nog geen vallen geteld.'}</p>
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
      {tab === 'week' && kingPerDay.length > 0 && (
        <div className="card mt-4 p-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ice-300">Valkoning per dag</p>
          {kingPerDay.map((k) => (
            <p key={k.day} className="flex items-center gap-2 py-1 text-sm"><span className="w-28 text-white/60">{formatDay(k.day)}</span><Avatar p={participants.find((p) => p.id === k.pid)} size={22} /> {participants.find((p) => p.id === k.pid)?.name} <span className="ml-auto">{k.n}</span></p>
          ))}
        </div>
      )}
      <p className="mt-4 px-1 text-xs text-white/50">Puur voor de lol: vallen tellen niet mee voor het klassement. De valkoning van de week wordt op de finaleavond bekendgemaakt.</p>
    </div>
  )
}
