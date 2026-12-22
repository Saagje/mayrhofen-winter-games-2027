import { useState } from 'react'
import { Shuffle, Trash2 } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../../lib/supabase'
import type { RoundCategory, RoundStatus, VoteCategory, VoteProgress, VoteRound } from '../../lib/types'
import { Section, toast, useConfirm } from '../../components/ui'
import { formatDay } from '../../lib/time'

const statusChip: Record<RoundStatus, string> = {
  concept: 'bg-white/10 text-white/70',
  open: 'bg-emerald-500/20 text-emerald-300',
  gesloten: 'bg-ice-400/20 text-ice-200',
  gepubliceerd: 'bg-gold/20 text-gold',
}

export function RoundsAdmin() {
  const { days, today, participants, settings } = useApp()
  const [auto, setAuto] = useState(settings?.vote_auto ?? true)
  const [openT, setOpenT] = useState(settings?.vote_open_time?.slice(0, 5) ?? '17:00')
  const [closeT, setCloseT] = useState(settings?.vote_close_time?.slice(0, 5) ?? '20:30')

  async function saveAuto() {
    if (closeT <= openT) return toast('De uitslagtijd moet na de openingstijd liggen', 'err')
    const r = await supabase.from('settings').update({ vote_auto: auto, vote_open_time: openT, vote_close_time: closeT }).eq('id', 1)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Opgeslagen')
  }
  const confirm = useConfirm()
  const data = useLive(['vote_rounds', 'vote_round_categories', 'vote_categories', 'vote_progress'], async () => {
    const [rounds, rc, cats, prog] = await Promise.all([
      q(supabase.from('vote_rounds').select('*').order('day', { ascending: false }).order('created_at', { ascending: false })),
      q(supabase.from('vote_round_categories').select('*')),
      q(supabase.from('vote_categories').select('*').order('sort')),
      q(supabase.from('vote_progress').select('*')),
    ])
    return { rounds: rounds as VoteRound[], rc: rc as RoundCategory[], cats: cats as VoteCategory[], prog: prog as VoteProgress[] }
  })
  const [day, setDay] = useState(days.includes(today) ? today : days[0])
  const [sel, setSel] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const d = data.data
  const activeCats = (d?.cats ?? []).filter((c) => c.active)
  const usage = (id: string) => (d?.rc ?? []).filter((x) => x.category_id === id).length

  function suggest() {
    // 5 actieve categorieën die het minst gebruikt zijn (met wat willekeur) — zo wisselen ze elke dag.
    const sorted = [...activeCats].sort((a, b) => usage(a.id) - usage(b.id) || Math.random() - 0.5)
    setSel(sorted.slice(0, 5).map((c) => c.id))
  }

  async function create() {
    if (!sel.length) return toast('Kies minimaal één categorie', 'err')
    setBusy(true)
    try {
      const n = days.indexOf(day) + 1
      const r = await q(supabase.from('vote_rounds').insert({ day, title: n > 0 ? `Stemronde dag ${n}` : `Stemronde ${formatDay(day)}` }).select().single())
      const id = (r as VoteRound).id
      await q(supabase.from('vote_round_categories').insert(sel.map((c) => ({ round_id: id, category_id: c }))))
      toast('Stemronde aangemaakt (concept). Open hem zodra iedereen mag stemmen.')
      setSel([])
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  async function setStatus(r: VoteRound, status: RoundStatus) {
    const msg: Record<string, string> = {
      open: `“${r.title}” openen? Iedereen kan dan stemmen.`,
      gesloten: `“${r.title}” sluiten? Daarna kan niemand meer stemmen en worden de winnaars berekend.`,
      gepubliceerd: `De uitslag van “${r.title}” bekendmaken aan iedereen?`,
      concept: `“${r.title}” terugzetten naar concept?`,
    }
    if (!(await confirm.ask(msg[status]))) return
    try {
      await rpc('admin_set_round_status', { p_round: r.id, p_status: status })
      toast('Status bijgewerkt')
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  async function remove(r: VoteRound) {
    if (!(await confirm.ask(`“${r.title}” definitief verwijderen, inclusief alle stemmen en uitslagen?`))) return
    const res = await supabase.from('vote_rounds').delete().eq('id', r.id)
    if (res.error) toast(errMsg(res.error), 'err')
    data.reload()
  }

  async function toggleCat(r: VoteRound, catId: string, on: boolean) {
    const res = on
      ? await supabase.from('vote_round_categories').delete().match({ round_id: r.id, category_id: catId })
      : await supabase.from('vote_round_categories').insert({ round_id: r.id, category_id: catId })
    if (res.error) toast(errMsg(res.error), 'err')
    data.reload()
  }

  return (
    <div>
      {confirm.node}
      <Section title="Elke avond automatisch">
        <div className="card space-y-3 p-4">
          <label className="flex items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-orange-500" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
            <span className="text-sm">Stemronde vanzelf openen en de uitslag vanzelf bekendmaken (dag 1 t/m de dag vóór vertrek)</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">Open om</span><input type="time" className="input" value={openT} onChange={(e) => setOpenT(e.target.value)} /></label>
            <label className="block"><span className="label">Uitslag om</span><input type="time" className="input" value={closeT} onChange={(e) => setCloseT(e.target.value)} /></label>
          </div>
          <button className="btn-primary w-full" onClick={saveAuto}>Opslaan</button>
          <p className="text-xs text-white/50">In de automatische ronde zitten altijd de drie medailles (Topper, Pechvogel, Clown) plus 2 wisselende categorieën. Heb je voor die dag zelf al een ronde gemaakt, dan maakt de app er geen extra bij. Je kunt een ronde ook altijd zelf eerder sluiten of bekendmaken. Zet je de finale aan, dan wordt een lopende ronde meteen bekendgemaakt, zodat de finale klopt.</p>
        </div>
      </Section>

      <Section title="Nieuwe stemronde">
        <div className="card space-y-3 p-4">
          <label className="block">
            <span className="label">Dag</span>
            <select className="input" value={day} onChange={(e) => setDay(e.target.value)}>
              {days.map((x, i) => <option key={x} value={x}>Dag {i + 1} — {formatDay(x)}</option>)}
            </select>
          </label>
          <div className="flex items-center justify-between">
            <span className="label mb-0!">Categorieën ({sel.length}/5 aanbevolen)</span>
            <button type="button" className="btn-ghost btn-sm" onClick={suggest}><Shuffle size={14} /> Kies 5 wisselend</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeCats.map((c) => {
              const on = sel.includes(c.id)
              return (
                <button key={c.id} type="button" onClick={() => setSel(on ? sel.filter((x) => x !== c.id) : [...sel, c.id])} className={`chip py-2 text-sm ${on ? 'bg-orange-500 text-white' : 'bg-white/10'}`}>
                  {c.emoji} {c.name} <span className="opacity-60">({usage(c.id)}×)</span>
                </button>
              )
            })}
          </div>
          <button className="btn-primary w-full" onClick={create} disabled={busy || !sel.length}>Stemronde aanmaken</button>
        </div>
      </Section>

      <Section title="Alle stemrondes">
        <div className="grid gap-3">
          {(d?.rounds ?? []).map((r) => {
            const cats = (d?.rc ?? []).filter((x) => x.round_id === r.id).map((x) => x.category_id)
            const prog = (d?.prog ?? []).filter((p) => p.round_id === r.id)
            return (
              <div key={r.id} className="card p-4">
                <div className="mb-2 flex items-center gap-2">
                  <p className="flex-1 font-bold">{r.title} <span className="text-sm font-normal text-white/50">· {formatDay(r.day)}</span></p>
                  <span className={`chip ${statusChip[r.status]}`}>{r.status}</span>
                </div>
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {(r.status === 'concept' ? activeCats : (d?.cats ?? []).filter((c) => cats.includes(c.id))).map((c) => {
                    const on = cats.includes(c.id)
                    const n = prog.find((p) => p.category_id === c.id)?.voters ?? 0
                    return r.status === 'concept' ? (
                      <button key={c.id} onClick={() => toggleCat(r, c.id, on)} className={`chip ${on ? 'bg-orange-500/80 text-white' : 'bg-white/5 text-white/40'}`}>{c.emoji} {c.name}</button>
                    ) : (
                      <span key={c.id} className="chip bg-white/10">{c.emoji} {c.name} · {n}/{participants.filter((p) => p.active).length}</span>
                    )
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.status === 'concept' && <button className="btn-primary btn-sm" onClick={() => setStatus(r, 'open')}>Openen</button>}
                  {r.status === 'open' && <button className="btn-primary btn-sm" onClick={() => setStatus(r, 'gesloten')}>Sluiten & winnaars berekenen</button>}
                  {r.status === 'open' && <button className="btn-ghost btn-sm" onClick={() => setStatus(r, 'concept')}>Terug naar concept</button>}
                  {r.status === 'gesloten' && <button className="btn-primary btn-sm" onClick={() => setStatus(r, 'gepubliceerd')}>Uitslag bekendmaken 🏆</button>}
                  {r.status === 'gesloten' && <button className="btn-ghost btn-sm" onClick={() => setStatus(r, 'open')}>Heropenen</button>}
                  {r.status === 'gepubliceerd' && <button className="btn-ghost btn-sm" onClick={() => setStatus(r, 'gesloten')}>Uitslag weer verbergen</button>}
                  <button className="btn-ghost btn-sm ml-auto text-red-300" onClick={() => remove(r)} aria-label="Verwijderen"><Trash2 size={14} /></button>
                </div>
              </div>
            )
          })}
          {d && d.rounds.length === 0 && <p className="card p-4 text-center text-sm text-white/50">Nog geen stemrondes.</p>}
        </div>
      </Section>
      <p className="px-1 text-xs text-white/40">Werkwijze: maak een ronde aan → open hem → sluit hem ('s avonds) → maak de uitslag bekend. Bij sluiten worden de winnaars automatisch berekend (5/3/1 punten; gelijke stand = gedeelde plaats). Individuele stemmen zijn voor niemand zichtbaar, ook niet voor beheerders.</p>
    </div>
  )
}
