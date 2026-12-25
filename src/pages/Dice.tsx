import { useState } from 'react'
import { Dices, RotateCcw, Shuffle } from 'lucide-react'
import confetti from 'canvas-confetti'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import { Avatar, PageHeader, Spinner, Tabs, medalFor, toast } from '../components/ui'
import { ParticipantPicker } from '../components/ParticipantPicker'
import { timeAgo } from '../lib/time'

type Throw = [number, number]
type Turn = { p: string; throws: Throw[]; score: number; tiebreak?: boolean }
export type DiceGame = { id: string; players: string[]; max_throws: number; rolls: Turn[]; mexico_count: number; loser_id: string; loser_score: string | null; spin_text: string | null; created_at: string }

/** Mexico (2-1) is het hoogst, dan dubbel 6 t/m dubbel 1, dan 65 t/m 31. */
export const scoreOf = ([a, b]: Throw) => {
  const hi = Math.max(a, b), lo = Math.min(a, b)
  if (hi === 2 && lo === 1) return 1000
  if (a === b) return 100 * a
  return hi * 10 + lo
}
export const labelOf = (s: number) => (s === 1000 ? 'Mexico!' : s >= 100 ? `dubbel ${s / 100}` : String(s))
const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]], 2: [[27, 27], [73, 73]], 3: [[27, 27], [50, 50], [73, 73]],
  4: [[27, 27], [73, 27], [27, 73], [73, 73]], 5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
  6: [[27, 25], [73, 25], [27, 50], [73, 50], [27, 75], [73, 75]],
}
/** Grote getekende dobbelsteen. */
function Die({ v, size = 120, dim = false, spin = false }: { v: number; size?: number; dim?: boolean; spin?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={`drop-shadow-xl transition-transform ${spin ? 'rotate-12 scale-95' : ''}`} style={{ opacity: dim ? 0.2 : 1 }}>
      <rect x="3" y="3" width="94" height="94" rx="18" fill="#fff" stroke="#cbd5e1" strokeWidth="2" />
      {(PIPS[v] ?? []).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="9" fill={v === 1 ? '#dc2626' : '#0f172a'} />)}
    </svg>
  )
}
const roll = (): Throw => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]

export default function Dice() {
  const { meId, participants, byId } = useApp()
  const [players, setPlayers] = useState<string[]>([])
  const [real, setReal] = useState(false)
  const [order, setOrder] = useState<string[] | null>(null)
  const [idx, setIdx] = useState(0)
  const [maxThrows, setMaxThrows] = useState<number | null>(null)
  const [cur, setCur] = useState<Throw[]>([])
  const [turns, setTurns] = useState<Turn[]>([])
  const [tie, setTie] = useState<string[] | null>(null)
  const [rolling, setRolling] = useState<Throw | null>(null)
  const [pick, setPick] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<DiceGame | null>(null)
  const [tab, setTab] = useState<'klassement' | 'potjes'>('klassement')
  const data = useLive(['dice_games'], async () => (await q(supabase.from('dice_games').select('*').order('created_at', { ascending: false }))) as DiceGame[])

  const round = tie ?? order ?? []
  const who = round[idx]
  const limit = tie ? 1 : maxThrows ?? 3
  const last = cur[cur.length - 1]
  const lastScore = last ? scoreOf(last) : 0
  const canAgain = cur.length > 0 && cur.length < limit && lastScore !== 1000

  function start() {
    if (players.length < 2) return toast('Kies minimaal 2 spelers', 'err')
    const s = Math.floor(Math.random() * players.length)
    setOrder([...players.slice(s), ...players.slice(0, s)])
    setIdx(0); setMaxThrows(null); setCur([]); setTurns([]); setTie(null); setResult(null)
  }
  function reset() {
    setOrder(null); setResult(null); setTie(null); setCur([]); setTurns([])
  }

  function addThrow(t: Throw) {
    const next = [...cur, t]
    setCur(next)
    if (scoreOf(t) === 1000) confetti({ particleCount: 60, spread: 60, origin: { y: 0.6 } })
    if (next.length >= limit || scoreOf(t) === 1000) setTimeout(() => stand(next), 900)
  }
  function doRoll() {
    if (rolling) return
    let n = 0
    const iv = setInterval(() => {
      setRolling(roll())
      if (++n >= 8) {
        clearInterval(iv)
        const t = roll()
        setRolling(null)
        addThrow(t)
      }
    }, 70)
  }
  function realPick(v: number) {
    const np = [...pick, v]
    if (np.length < 2) return setPick(np)
    setPick([])
    addThrow([np[0], np[1]])
  }

  function stand(throws = cur) {
    if (!throws.length || !who) return
    const t: Turn = { p: who, throws, score: scoreOf(throws[throws.length - 1]), ...(tie ? { tiebreak: true } : {}) }
    const all = [...turns, t]
    setTurns(all)
    setCur([])
    if (!tie && maxThrows === null) setMaxThrows(throws.length)
    if (idx + 1 < round.length) return setIdx(idx + 1)
    // Ronde klaar: wie heeft het laagst?
    const thisRound = all.slice(all.length - round.length)
    const low = Math.min(...thisRound.map((x) => x.score))
    const losers = thisRound.filter((x) => x.score === low).map((x) => x.p)
    if (losers.length > 1) {
      toast(`Gelijk met ${labelOf(low)}! ${losers.map((p) => byId.get(p)?.name).join(' en ')} gooien af`)
      setTie(losers)
      setIdx(0)
      return
    }
    void finish(losers[0], low, all)
  }

  async function finish(loser: string, low: number, all: Turn[]) {
    setBusy(true)
    const row = {
      players: order, max_throws: maxThrows ?? all[0]?.throws.length ?? 3, rolls: all, loser_id: loser, created_by: meId,
      mexico_count: all.filter((t) => t.score === 1000).length, loser_score: labelOf(low),
    }
    const r = await supabase.from('dice_games').insert(row).select().single()
    setBusy(false)
    if (r.error) return toast(errMsg(r.error), 'err')
    setResult(r.data as DiceGame)
    confetti({ particleCount: 80, spread: 70, origin: { y: 0.7 } })
    data.reload()
  }

  const games = data.data ?? []
  const losses = new Map<string, number>(), played = new Map<string, number>(), mexicos = new Map<string, number>()
  games.forEach((g) => {
    losses.set(g.loser_id, (losses.get(g.loser_id) ?? 0) + 1)
    g.players.forEach((p) => played.set(p, (played.get(p) ?? 0) + 1))
    g.rolls.forEach((t) => t.score === 1000 && mexicos.set(t.p, (mexicos.get(t.p) ?? 0) + 1))
  })
  const board = [...played.keys()].map((id) => ({ id, l: losses.get(id) ?? 0, n: played.get(id) ?? 0, m: mexicos.get(id) ?? 0 })).sort((a, b) => b.l - a.l || a.n - b.n)
  const rankOf = (l: number) => 1 + board.filter((x) => x.l > l).length
  const shown = rolling ?? last

  return (
    <div>
      <PageHeader title="Mexen" subtitle="Dobbelen met 2 stenen, laagste verliest" icon={<span className="text-3xl">🎲</span>} />

      {!order ? (
        <div className="card mb-4 space-y-3 p-4">
          <details className="text-sm text-white/70">
            <summary className="cursor-pointer font-semibold text-white">Spelregels</summary>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>De hoogste steen telt als tiental: 6 en 4 is <b>64</b>.</li>
              <li>Dubbel is een honderdtal: dubbel 3 is <b>300</b>, en verslaat elke gewone worp.</li>
              <li><b>2 en 1 is Mexico</b>, de hoogste worp. Dan is je beurt meteen klaar.</li>
              <li>Je gooit maximaal 3 keer en je laatste worp telt. Hoe vaak de eerste speler gooit, is het maximum voor de rest.</li>
              <li>De laagste worp verliest en draait aan het Challenge rad. Gelijk laagst? Dan gooien die spelers één keer af.</li>
            </ul>
          </details>
          <div className="flex items-center justify-between">
            <span className="label mb-0!">Wie doen er mee? ({players.length})</span>
            <button className="text-xs text-orange-400" onClick={() => setPlayers(players.length ? [] : participants.filter((p) => p.active).map((p) => p.id))}>{players.length ? 'Niemand' : 'Iedereen'}</button>
          </div>
          <ParticipantPicker participants={participants} selected={players} multi onToggle={(id) => setPlayers(players.includes(id) ? players.filter((x) => x !== id) : [...players, id])} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} /> We gooien met echte stenen (ik tik de ogen in)</label>
          <button className="btn-primary w-full" disabled={players.length < 2} onClick={start}><Shuffle size={18} /> Start en loot wie begint</button>
        </div>
      ) : result ? (
        <div className="animate-pop mb-4 rounded-3xl bg-gradient-to-br from-orange-500 to-red-600 p-5 text-center">
          <p className="text-sm font-semibold text-white/80">Laagste worp ({result.loser_score})…</p>
          <div className="my-3 flex justify-center"><Avatar p={byId.get(result.loser_id)} size={84} ring="gold" /></div>
          <p className="h-display text-3xl">{byId.get(result.loser_id)?.name}</p>
          {result.spin_text && <p className="mt-3 rounded-2xl bg-black/20 p-3 text-lg font-bold">🎡 {result.spin_text}</p>}
          <button className="btn mt-4 w-full bg-white text-navy-900" onClick={start}><RotateCcw size={18} /> Nog een potje</button>
          <button className="mt-2 w-full text-xs text-white/70" onClick={reset}>Andere spelers</button>
        </div>
      ) : (
        <div className="card mb-4 p-4">
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-ice-300">
            {tie ? '⚔️ Afgooien' : `🎲 Beurt ${idx + 1} van ${round.length}`} · max {limit} {limit === 1 ? 'worp' : 'worpen'}
          </p>
          <div className="mb-3 flex items-center gap-3">
            <Avatar p={byId.get(who)} size={44} />
            <p className="text-lg"><b>{byId.get(who)?.name}</b> is aan de beurt</p>
          </div>
          <div className="my-4 flex justify-center gap-5">
            {shown ? <><Die v={shown[0]} spin={!!rolling} /><Die v={shown[1]} spin={!!rolling} /></> : <><Die v={1} dim /><Die v={1} dim /></>}
          </div>
          {last && !rolling && <p className={`h-display mb-3 text-center text-3xl ${lastScore === 1000 ? 'text-yellow-300' : ''}`}>{labelOf(lastScore)}</p>}
          {cur.length > 1 && <p className="mb-2 text-center text-xs text-white/50">Eerder: {cur.slice(0, -1).map((t) => labelOf(scoreOf(t))).join(', ')}</p>}

          {real && (cur.length === 0 || canAgain) ? (
            <div>
              <p className="mb-1 text-center text-sm text-white/60">{pick.length ? `Eerste steen: ${pick[0]}. En de tweede?` : 'Tik de ogen van de twee stenen in'}</p>
              <div className="mb-2 grid grid-cols-6 gap-1.5">
                {[1, 2, 3, 4, 5, 6].map((v) => <button key={v} className="flex justify-center rounded-xl bg-white/10 p-1.5 active:scale-95" onClick={() => realPick(v)}><Die v={v} size={44} /></button>)}
              </div>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            {!real && (cur.length === 0 || canAgain) && (
              <button className={`btn-primary ${cur.length === 0 ? 'col-span-2' : ''}`} disabled={!!rolling || busy} onClick={doRoll}><Dices size={18} /> {cur.length ? 'Nog eens' : 'Gooien'}</button>
            )}
            {cur.length > 0 && canAgain && (
              <button className={`btn bg-white/10 ${real ? 'col-span-2' : ''}`} disabled={!!rolling || busy} onClick={() => stand()}>Laten staan</button>
            )}
          </div>

          {turns.length > 0 && (
            <div className="mt-4 space-y-1 border-t border-white/10 pt-3 text-sm">
              {turns.map((t, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Avatar p={byId.get(t.p)} size={22} />
                  <span className="flex-1">{byId.get(t.p)?.name}{t.tiebreak && <span className="text-white/40"> (afgooien)</span>}</span>
                  <span className="text-white/40">{t.throws.length}×</span>
                  <b className={t.score === 1000 ? 'text-yellow-300' : ''}>{labelOf(t.score)}</b>
                </div>
              ))}
            </div>
          )}
          <button className="mt-3 w-full text-center text-xs text-white/40" onClick={reset}>Stoppen</button>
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
              {x.m > 0 && <span className="text-xs text-yellow-300">{x.m}× Mexico</span>}
              <span className="text-xs text-white/50">{x.n} gespeeld</span>
              <span className="h-display w-8 text-right text-xl">{x.l}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="card divide-y divide-white/5">
          {games.slice(0, 30).map((g) => (
            <div key={g.id} className="px-4 py-3 text-sm">
              <p>🎲 <b>{byId.get(g.loser_id)?.name}</b> verloor{g.loser_score ? ` met ${g.loser_score}` : ''} · {g.players.length} spelers{g.mexico_count ? ` · ${g.mexico_count}× Mexico` : ''} · <span className="text-white/50">{timeAgo(g.created_at)}</span></p>
              {g.spin_text && <p className="text-xs text-white/50">🎡 {g.spin_text}</p>}
            </div>
          ))}
        </div>
      )}
      <p className="mt-4 px-1 text-xs text-white/50">Puur voor de lol: telt niet mee voor het klassement. De verliezer draait automatisch aan het Challenge rad. Op de finaleavond worden de grootste verliezer en de Mexico-koning gekroond.</p>
    </div>
  )
}
