import { useState } from 'react'
import { Undo2, Shuffle, RotateCcw } from 'lucide-react'
import confetti from 'canvas-confetti'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import { Avatar, PageHeader, Spinner, Tabs, medalFor, toast } from '../components/ui'
import { ParticipantPicker } from '../components/ParticipantPicker'
import { timeAgo } from '../lib/time'

export type FingerGame = { id: string; kind: 'vingeren' | 'vijfen'; players: string[]; out_order: string[]; loser_id: string; created_by: string | null; spin_text: string | null; created_at: string }

const RULES = {
  vingeren: 'Iedereen legt een vinger op de rand van een glas. Om de beurt roept iemand een getal en tegelijk laat iedereen zijn vinger liggen of haalt hem weg. Klopt het getal met het aantal vingers dat blijft liggen? Dan is de roeper eruit. De laatste die overblijft, verliest.',
  vijfen: 'Iedereen steekt een vuist uit. Om de beurt roept iemand een veelvoud van vijf (0, 5, 10…) en tegelijk houdt iedereen zijn hand dicht (0) of open (5). Klopt het totaal? Dan is de roeper eruit. De laatste die overblijft, verliest.',
}

export default function Fingers() {
  const { meId, participants, byId } = useApp()
  const [kind, setKind] = useState<'vingeren' | 'vijfen'>('vingeren')
  const [players, setPlayers] = useState<string[]>([])
  const [started, setStarted] = useState(false)
  const [starter, setStarter] = useState<string | null>(null)
  const [out, setOut] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<FingerGame | null>(null)
  const [tab, setTab] = useState<'klassement' | 'potjes'>('klassement')
  const data = useLive(['finger_games'], async () => (await q(supabase.from('finger_games').select('*').order('created_at', { ascending: false }))) as FingerGame[])

  const left = players.filter((p) => !out.includes(p))

  function start() {
    if (players.length < 2) return toast('Kies minimaal 2 spelers', 'err')
    setStarter(players[Math.floor(Math.random() * players.length)])
    setOut([])
    setResult(null)
    setStarted(true)
  }
  async function knockOut(id: string) {
    const nextOut = [...out, id]
    setOut(nextOut)
    const remaining = players.filter((p) => !nextOut.includes(p))
    if (remaining.length === 1) await finish(remaining[0], nextOut)
  }
  async function finish(loser: string, order: string[]) {
    setBusy(true)
    const r = await supabase.from('finger_games').insert({ kind, players, out_order: order, loser_id: loser, created_by: meId }).select().single()
    setBusy(false)
    if (r.error) {
      setOut(order.slice(0, -1))
      return toast(errMsg(r.error), 'err')
    }
    setResult(r.data as FingerGame)
    confetti({ particleCount: 80, spread: 70, origin: { y: 0.7 } })
    data.reload()
  }
  function again() {
    setStarted(false)
    setResult(null)
    setOut([])
  }

  const games = data.data ?? []
  const losses = new Map<string, number>()
  const played = new Map<string, number>()
  games.forEach((g) => {
    losses.set(g.loser_id, (losses.get(g.loser_id) ?? 0) + 1)
    g.players.forEach((p) => played.set(p, (played.get(p) ?? 0) + 1))
  })
  const board = [...played.keys()].map((id) => ({ id, l: losses.get(id) ?? 0, n: played.get(id) ?? 0 })).sort((a, b) => b.l - a.l || a.n - b.n)
  const rankOf = (l: number) => 1 + board.filter((x) => x.l > l).length

  return (
    <div>
      <PageHeader title="Vingeren & Vijfen" subtitle="Wie blijft als laatste over?" icon={<span className="text-3xl">☝️</span>} />

      {!started ? (
        <div className="card mb-4 space-y-3 p-4">
          <div className="grid grid-cols-2 gap-2">
            {(['vingeren', 'vijfen'] as const).map((k) => (
              <button key={k} onClick={() => setKind(k)} className={`rounded-2xl py-3 font-bold ${kind === k ? 'bg-orange-500 text-white' : 'bg-white/10'}`}>{k === 'vingeren' ? '☝️ Vingeren' : '🖐️ Vijfen'}</button>
            ))}
          </div>
          <details className="text-sm text-white/70"><summary className="cursor-pointer font-semibold text-white">Spelregels</summary><p className="mt-1">{RULES[kind]}</p></details>
          <div className="flex items-center justify-between">
            <span className="label mb-0!">Wie doen er mee? ({players.length})</span>
            <button className="text-xs text-orange-400" onClick={() => setPlayers(players.length ? [] : participants.filter((p) => p.active).map((p) => p.id))}>{players.length ? 'Niemand' : 'Iedereen'}</button>
          </div>
          <ParticipantPicker participants={participants} selected={players} multi onToggle={(id) => setPlayers(players.includes(id) ? players.filter((x) => x !== id) : [...players, id])} />
          <button className="btn-primary w-full" disabled={players.length < 2} onClick={start}><Shuffle size={18} /> Start en loot wie begint</button>
        </div>
      ) : result ? (
        <div className="animate-pop mb-4 rounded-3xl bg-gradient-to-br from-orange-500 to-red-600 p-5 text-center">
          <p className="text-sm font-semibold text-white/80">De verliezer is…</p>
          <div className="my-3 flex justify-center"><Avatar p={byId.get(result.loser_id)} size={84} ring="gold" /></div>
          <p className="h-display text-3xl">{byId.get(result.loser_id)?.name}</p>
          {result.spin_text && <p className="mt-3 rounded-2xl bg-black/20 p-3 text-lg font-bold">🎡 {result.spin_text}</p>}
          <button className="btn mt-4 w-full bg-white text-navy-900" onClick={again}><RotateCcw size={18} /> Nog een potje</button>
        </div>
      ) : (
        <div className="card mb-4 p-4">
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-ice-300">{kind === 'vingeren' ? '☝️ Vingeren' : '🖐️ Vijfen'} · {left.length} over</p>
          {starter && <p className="mb-3 text-lg">🎲 <b>{byId.get(starter)?.name}</b> begint!</p>}
          <p className="mb-2 text-sm text-white/60">Tik op wie eruit is:</p>
          <div className="grid grid-cols-3 gap-2">
            {left.map((id) => (
              <button key={id} disabled={busy} onClick={() => knockOut(id)} className="flex flex-col items-center gap-1 rounded-2xl bg-white/5 p-2.5 active:scale-95">
                <Avatar p={byId.get(id)} size={44} />
                <span className="text-sm font-semibold">{byId.get(id)?.name}</span>
              </button>
            ))}
          </div>
          {out.length > 0 && (
            <div className="mt-3 flex items-center gap-2 text-sm text-white/50">
              <span className="flex-1">Eruit: {out.map((id) => byId.get(id)?.name).join(', ')}</span>
              <button className="btn btn-sm bg-white/10" onClick={() => setOut(out.slice(0, -1))}><Undo2 size={14} /> Oeps</button>
            </div>
          )}
          <button className="mt-3 w-full text-center text-xs text-white/40" onClick={again}>Stoppen</button>
        </div>
      )}

      <Tabs value={tab} onChange={setTab} options={[{ value: 'klassement', label: 'Vaakst verloren' }, { value: 'potjes', label: 'Laatste potjes' }]} />
      {!data.data ? <Spinner /> : games.length === 0 ? (
        <p className="card p-4 text-center text-sm text-white/50">Nog geen potjes gespeeld.</p>
      ) : tab === 'klassement' ? (
        <div className="card divide-y divide-white/5">
          {board.map((x) => (
            <div key={x.id} className="flex items-center gap-3 px-4 py-3">
              <span className="w-6 text-center">{x.l ? medalFor(rankOf(x.l)) ?? rankOf(x.l) : '–'}</span>
              <Avatar p={byId.get(x.id)} size={32} />
              <p className="flex-1 font-semibold">{byId.get(x.id)?.name}</p>
              <span className="text-xs text-white/50">{x.n} gespeeld</span>
              <span className="h-display w-8 text-right text-xl">{x.l}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="card divide-y divide-white/5">
          {games.slice(0, 30).map((g) => (
            <div key={g.id} className="px-4 py-3 text-sm">
              <p><span className="mr-1">{g.kind === 'vingeren' ? '☝️' : '🖐️'}</span><b>{byId.get(g.loser_id)?.name}</b> verloor · {g.players.length} spelers · <span className="text-white/50">{timeAgo(g.created_at)}</span></p>
              {g.spin_text && <p className="text-xs text-white/50">🎡 {g.spin_text}</p>}
            </div>
          ))}
        </div>
      )}
      <p className="mt-4 px-1 text-xs text-white/50">Puur voor de lol: telt niet mee voor het klassement. De verliezer draait automatisch aan het Challenge rad. Op de finaleavond wordt de grootste verliezer gekroond.</p>
    </div>
  )
}
