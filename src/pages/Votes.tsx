import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Vote as VoteIcon, Check, Lock, Users } from 'lucide-react'
import confetti from 'canvas-confetti'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { RoundCategory, RoundResult, VoteCategory, VoteProgress, VoteRound } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Section, Spinner, toast } from '../components/ui'
import { ParticipantPicker } from '../components/ParticipantPicker'
import { Podium } from '../components/Podium'
import { formatDay } from '../lib/time'
import { MedalsCard, medalStates } from '../components/Medals'

export default function Votes() {
  const { participants, byId, settings } = useApp()
  const [params] = useSearchParams()
  const data = useLive(['vote_rounds', 'vote_round_categories', 'vote_categories', 'vote_progress', 'round_results'], async () => {
    const [rounds, rc, cats, progress, results] = await Promise.all([
      q(supabase.from('vote_rounds').select('*').order('day', { ascending: false }).order('created_at', { ascending: false })),
      q(supabase.from('vote_round_categories').select('*')),
      q(supabase.from('vote_categories').select('*').order('sort')),
      q(supabase.from('vote_progress').select('*')),
      q(supabase.from('round_results').select('*')),
    ])
    return {
      rounds: rounds as VoteRound[],
      rc: rc as RoundCategory[],
      cats: new Map((cats as VoteCategory[]).map((c) => [c.id, c])),
      progress: progress as VoteProgress[],
      results: results as RoundResult[],
    }
  })

  if (!data.data)
    return data.error ? (
      <div>
        <PageHeader title="Stemrondes" subtitle="Anoniem stemmen" icon={<VoteIcon className="text-orange-400" />} />
        <Empty icon="⚠️" text={`Laden mislukt: ${data.error}`} />
        <button className="mx-auto mt-3 block rounded-full bg-white/10 px-4 py-2 text-sm font-bold" onClick={() => data.reload()}>
          Opnieuw proberen
        </button>
      </div>
    ) : (
      <Spinner />
    )
  const { rounds } = data.data
  const visible = rounds.filter((r) => r.status !== 'concept')
  const open = visible.filter((r) => r.status === 'open')
  const closed = visible.filter((r) => r.status === 'gesloten')
  const published = visible.filter((r) => r.status === 'gepubliceerd')
  const focus = params.get('ronde')

  return (
    <div>
      <PageHeader title="Stemrondes" subtitle="Anoniem stemmen" icon={<VoteIcon className="text-orange-400" />} />
      {visible.length === 0 && (
        <Empty
          icon="🗳️"
          text={settings?.vote_auto ? `Elke avond om ${settings.vote_open_time.slice(0, 5)} gaat de stemronde vanzelf open. Om ${settings.vote_close_time.slice(0, 5)} is de uitslag bekend.` : 'Er zijn nog geen stemrondes. De beheerder opent elke dag een nieuwe ronde.'}
        />
      )}
      {open.map((r) => (
        <OpenRound key={r.id} round={r} data={data.data!} activeCount={participants.filter((p) => p.active).length} />
      ))}
      <MedalsCard states={medalStates(rounds, data.data.results, [...data.data.cats.values()])} byId={byId} />
      {closed.map((r) => (
        <div key={r.id} className="card mb-4 flex items-center gap-3 p-4">
          <Lock className="text-ice-300" />
          <div>
            <p className="font-bold">{r.title}</p>
            <p className="text-sm text-white/60">Stemronde gesloten — de uitslag wordt binnenkort bekendgemaakt…</p>
          </div>
        </div>
      ))}
      {published.length > 0 && (
        <Section title="Uitslagen">
          {published.map((r, i) => (
            <PublishedRound key={r.id} round={r} data={data.data!} initiallyOpen={focus ? focus === r.id : i === 0} />
          ))}
        </Section>
      )}
      <p className="mt-6 px-2 text-center text-xs text-white/40">
        Punten per categorie: 1e plaats 5 pt, 2e plaats 3 pt, 3e plaats 1 pt. Bij een gelijk aantal stemmen delen deelnemers de plaats en krijgen ze allemaal de punten van die plaats; de plaats(en) daarna vervallen (bijv. 1, 1, 3).
      </p>
    </div>
  )
}

type Data = { rc: RoundCategory[]; cats: Map<string, VoteCategory>; progress: VoteProgress[]; results: RoundResult[] }

function OpenRound({ round, data, activeCount }: { round: VoteRound; data: Data; activeCount: number }) {
  const { participants, meId, byId } = useApp()
  const [mine, setMine] = useState<Map<string, string> | null>(null)
  const [voters, setVoters] = useState(0)
  const [picking, setPicking] = useState<VoteCategory | null>(null)
  const [choice, setChoice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const cats = data.rc.filter((x) => x.round_id === round.id).map((x) => data.cats.get(x.category_id)!).filter(Boolean).sort((a, b) => a.sort - b.sort)
  const progressKey = data.progress.filter((p) => p.round_id === round.id).map((p) => p.voters).join(',')

  async function loadMine() {
    const rows = await rpc<{ category_id: string; nominee_id: string }[]>('my_votes', { p_round: round.id })
    setMine(new Map(rows.map((r) => [r.category_id, r.nominee_id])))
  }
  useEffect(() => {
    loadMine()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round.id])
  useEffect(() => {
    rpc<number>('round_voter_count', { p_round: round.id }).then(setVoters).catch(() => {})
  }, [round.id, progressKey])

  async function submit() {
    if (!picking || !choice) return
    setBusy(true)
    try {
      await rpc('cast_vote', { p_round: round.id, p_category: picking.id, p_nominee: choice })
      toast('Stem uitgebracht 🗳️')
      setPicking(null)
      setChoice(null)
      await loadMine()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  const done = mine ? cats.filter((c) => mine.has(c.id)).length : 0
  return (
    <div className="mb-5">
      <div className="card mb-3 overflow-hidden">
        <div className="bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-wider text-white/80">Open · {formatDay(round.day)}</p>
          <p className="h-display text-xl">{round.title}</p>
        </div>
        <div className="flex items-center gap-4 px-4 py-3 text-sm">
          <span className="flex items-center gap-1.5"><Users size={16} className="text-ice-300" /> {voters} van {activeCount} hebben gestemd</span>
          <span className="ml-auto font-semibold text-ice-200">Jij: {done}/{cats.length}</span>
        </div>
        <div className="mx-4 mb-4 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-ice-400 transition-all" style={{ width: `${activeCount ? (voters / activeCount) * 100 : 0}%` }} />
        </div>
      </div>
      <div className="grid gap-2">
        {cats.map((c) => {
          const voted = mine?.get(c.id)
          const count = data.progress.find((p) => p.round_id === round.id && p.category_id === c.id)?.voters ?? 0
          return (
            <button
              key={c.id}
              disabled={!!voted || !mine}
              onClick={() => { setPicking(c); setChoice(null) }}
              className={`card flex items-center gap-3 p-4 text-left transition active:scale-[.98] ${voted ? 'opacity-80' : 'hover:bg-white/10'}`}
            >
              <span className="text-3xl">{c.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{c.name}</p>
                <p className="text-xs text-white/50">{count} stem{count === 1 ? '' : 'men'} uitgebracht</p>
              </div>
              {voted ? (
                <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
                  <Check size={14} /> {byId.get(voted)?.name}
                </span>
              ) : (
                <span className="rounded-full bg-orange-500 px-3 py-1 text-xs font-bold">Stem</span>
              )}
            </button>
          )
        })}
      </div>
      <Modal open={!!picking} onClose={() => setPicking(null)} title={`${picking?.emoji} ${picking?.name}`}>
        <p className="mb-3 text-sm text-white/60">{picking?.description} Je stem is anoniem en kan niet worden gewijzigd.</p>
        <ParticipantPicker participants={participants} selected={choice ? [choice] : []} onToggle={setChoice} exclude={meId ? [meId] : []} />
        <button className="btn-primary sticky bottom-0 mt-4 w-full" disabled={!choice || busy} onClick={submit}>
          {choice ? `Stem op ${byId.get(choice)?.name}` : 'Kies een deelnemer'}
        </button>
      </Modal>
    </div>
  )
}

function PublishedRound({ round, data, initiallyOpen }: { round: VoteRound; data: Data; initiallyOpen: boolean }) {
  const { byId } = useApp()
  const [open, setOpen] = useState(initiallyOpen)
  const cats = data.rc.filter((x) => x.round_id === round.id).map((x) => data.cats.get(x.category_id)!).filter(Boolean).sort((a, b) => a.sort - b.sort)
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    if (open) confetti({ particleCount: 80, spread: 70, origin: { y: 0.4 }, colors: ['#ff7a1a', '#f6c544', '#9dd7f2', '#ffffff'] })
  }, [open, idx])
  const cat = cats[idx]
  const res = cat ? data.results.filter((r) => r.round_id === round.id && r.category_id === cat.id) : []
  return (
    <div className="card mb-3 overflow-hidden">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-4 py-3 text-left">
        <div>
          <p className="font-bold">{round.title}</p>
          <p className="text-xs text-white/50">{formatDay(round.day)} · {cats.length} categorieën</p>
        </div>
        <span className="text-sm text-orange-400">{open ? 'Sluiten' : 'Bekijken'}</span>
      </button>
      {open && cat && (
        <div className="border-t border-white/10 px-3 pb-4">
          <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 py-3">
            {cats.map((c, i) => (
              <button key={c.id} onClick={() => setIdx(i)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${i === idx ? 'bg-ice-200 text-navy-900' : 'bg-white/10'}`}>
                {c.emoji} {c.name}
              </button>
            ))}
          </div>
          {res.length === 0 ? (
            <p className="py-6 text-center text-sm text-white/50">Geen stemmen in deze categorie.</p>
          ) : (
            <div key={cat.id}>
              <Podium entries={res.map((r) => ({ participant: byId.get(r.participant_id)!, place: r.place, value: `${r.votes} stem${r.votes === 1 ? '' : 'men'} · +${r.points} pt` })).filter((e) => e.participant)} />
              <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs text-white/60">
                {res.sort((a, b) => a.place - b.place).map((r) => (
                  <span key={r.participant_id} className="flex items-center gap-1.5 rounded-full bg-white/5 px-2 py-1">
                    <Avatar p={byId.get(r.participant_id)} size={18} /> {r.place}e · {r.points} pt
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
