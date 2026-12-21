import { useState } from 'react'
import { Swords, Plus } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { Duel, DuelVote } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, Tabs, toast, useConfirm } from '../components/ui'
import { timeAgo, viennaDate } from '../lib/time'
import { ALL_DUEL_IDEAS, DUEL_IDEAS } from '../lib/duelIdeas'

const statusText: Record<Duel['status'], string> = {
  voorgesteld: 'Wacht op antwoord',
  geaccepteerd: 'Loopt: de groep stemt',
  geweigerd: 'Geweigerd 🐔',
  afgerond: 'Afgerond',
  geannuleerd: 'Geannuleerd',
}

export default function Duels() {
  const { meId, me, byId } = useApp()
  const [tab, setTab] = useState<'lopend' | 'klaar'>('lopend')
  const [open, setOpen] = useState(false)
  const confirm = useConfirm()
  const data = useLive(['duels', 'duel_votes'], async () => {
    const [duels, votes] = await Promise.all([q(supabase.from('duels').select('*').order('created_at', { ascending: false })), q(supabase.from('duel_votes').select('*'))])
    return { duels: duels as Duel[], votes: votes as DuelVote[] }
  })
  if (!data.data) return <Spinner />
  const { duels, votes } = data.data
  const running = duels.filter((d) => d.status === 'voorgesteld' || d.status === 'geaccepteerd')
  const done = duels.filter((d) => !(d.status === 'voorgesteld' || d.status === 'geaccepteerd'))
  const list = tab === 'lopend' ? running : done

  async function call(fn: string, args: Record<string, unknown>, ok: string) {
    try {
      await rpc(fn, args)
      toast(ok)
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  // Overzicht gewonnen/verloren
  const record = new Map<string, { w: number; l: number }>()
  for (const d of duels.filter((x) => x.status === 'afgerond' && x.winner_id)) {
    const loser = d.winner_id === d.challenger_id ? d.opponent_id : d.challenger_id
    record.set(d.winner_id!, { w: (record.get(d.winner_id!)?.w ?? 0) + 1, l: record.get(d.winner_id!)?.l ?? 0 })
    record.set(loser, { w: record.get(loser)?.w ?? 0, l: (record.get(loser)?.l ?? 0) + 1 })
  }
  const top = [...record.entries()].sort((a, b) => b[1].w - a[1].w || a[1].l - b[1].l).slice(0, 3)

  return (
    <div>
      {confirm.node}
      <PageHeader title="Duels" subtitle="Daag iemand uit" icon={<Swords className="text-ice-300" />} right={<button className="btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={18} /> Uitdagen</button>} />
      <p className="mb-3 px-1 text-sm text-white/60">Daag iemand uit voor een race, een weddenschap of wat dan ook. Wie verliest, tikt op “Ik heb verloren” en het duel is meteen klaar. Zijn jullie het niet eens? Dan stemt de rest van de groep. De winnaar krijgt de inzet aan punten, de verliezer verliest ze.</p>
      {top.length > 0 && (
        <div className="card mb-3 flex gap-3 overflow-x-auto p-3">
          {top.map(([pid, r]) => (
            <div key={pid} className="flex items-center gap-2 text-sm"><Avatar p={byId.get(pid)} size={26} /> <b>{byId.get(pid)?.name}</b> <span className="text-white/60">{r.w}W {r.l}V</span></div>
          ))}
        </div>
      )}
      <Tabs value={tab} onChange={setTab} options={[{ value: 'lopend', label: `Lopend (${running.length})` }, { value: 'klaar', label: 'Afgelopen' }]} />
      {list.length === 0 ? (
        <Empty icon="⚔️" text={tab === 'lopend' ? 'Geen lopende duels. Wie durft?' : 'Nog geen afgelopen duels.'} />
      ) : (
        <div className="grid gap-3">
          {list.map((d) => {
            const a = byId.get(d.challenger_id)
            const b = byId.get(d.opponent_id)
            const dv = votes.filter((v) => v.duel_id === d.id)
            const va = dv.filter((v) => v.pick_id === d.challenger_id).length
            const vb = dv.filter((v) => v.pick_id === d.opponent_id).length
            const myVote = dv.find((v) => v.voter_id === meId)?.pick_id
            const iAmIn = meId === d.challenger_id || meId === d.opponent_id
            return (
              <div key={d.id} className="card p-4">
                <div className="mb-2 flex items-center justify-between text-xs text-white/50">
                  <span>{statusText[d.status]}</span>
                  <span>{d.stake} pt · {timeAgo(d.created_at)}</span>
                </div>
                <p className="mb-3 text-lg font-bold">{d.title}</p>
                <div className="flex items-center gap-2">
                  {[{ p: a, id: d.challenger_id, v: va }, { p: b, id: d.opponent_id, v: vb }].map(({ p, id, v }, i) => (
                    <div key={id} className="contents">
                      {i === 1 && <span className="h-display text-white/40">vs</span>}
                      <button
                        disabled={d.status !== 'geaccepteerd' || iAmIn}
                        onClick={() => call('vote_duel', { p_duel: d.id, p_pick: id }, 'Stem opgeslagen')}
                        className={`flex flex-1 flex-col items-center gap-1 rounded-2xl p-3 ${d.winner_id === id ? 'bg-gold/20 outline outline-2 outline-gold' : myVote === id ? 'bg-orange-500/30 outline outline-2 outline-orange-500' : 'bg-white/5'}`}
                      >
                        <Avatar p={p} size={44} />
                        <span className="text-sm font-semibold">{p?.name}{d.winner_id === id && ' 🏆'}</span>
                        {(d.status === 'geaccepteerd' || d.status === 'afgerond') && <span className="text-xs text-white/60">{v} stem{v === 1 ? '' : 'men'}</span>}
                      </button>
                    </div>
                  ))}
                </div>
                {d.status === 'geaccepteerd' && !iAmIn && <p className="mt-2 text-center text-xs text-white/50">{myVote ? 'Je kunt je stem nog wijzigen.' : 'Tik op wie er volgens jou won.'}</p>}
                {d.status === 'afgerond' && !d.winner_id && <p className="mt-2 text-center text-sm">Gelijkspel 🤝, geen punten</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {d.status === 'voorgesteld' && meId === d.opponent_id && (
                    <>
                      <button className="btn-primary btn-sm flex-1" onClick={() => call('respond_duel', { p_duel: d.id, p_accept: true }, 'Duel geaccepteerd 🔥')}>Accepteren</button>
                      <button className="btn-ghost btn-sm flex-1" onClick={() => call('respond_duel', { p_duel: d.id, p_accept: false }, 'Duel geweigerd')}>Weigeren 🐔</button>
                    </>
                  )}
                  {d.status === 'geaccepteerd' && iAmIn && (
                    <button className="btn-ghost btn-sm flex-1" onClick={async () => (await confirm.ask(`Geef je toe dat je verloren hebt? ${byId.get(meId === d.challenger_id ? d.opponent_id : d.challenger_id)?.name ?? 'De ander'} krijgt dan meteen ${d.stake} punten en jij verliest er ${d.stake}.`)) && call('concede_duel', { p_duel: d.id }, 'Sportief! Duel afgerond 🏳️')}>Ik heb verloren 🏳️</button>
                  )}
                  {d.status === 'geaccepteerd' && (iAmIn || me?.is_admin) && (
                    <button className="btn-primary btn-sm flex-1" onClick={async () => (await confirm.ask(`Duel afronden? De stand is ${va}–${vb}.`)) && call('close_duel', { p_duel: d.id }, 'Duel afgerond')}>Afronden ({va}–{vb})</button>
                  )}
                  {((d.status === 'voorgesteld' && meId === d.challenger_id) || (me?.is_admin && (d.status === 'voorgesteld' || d.status === 'geaccepteerd'))) && (
                    <button className="btn-ghost btn-sm" onClick={async () => (await confirm.ask('Duel annuleren?')) && call('cancel_duel', { p_duel: d.id }, 'Duel geannuleerd')}>Annuleren</button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
      {open && <DuelForm duels={duels} onClose={() => setOpen(false)} onSaved={data.reload} />}
    </div>
  )
}

function DuelForm({ duels, onClose, onSaved }: { duels: Duel[]; onClose: () => void; onSaved: () => void }) {
  const { meId, participants, settings } = useApp()
  const limit = settings?.duel_daily_limit ?? 0
  const today = viennaDate()
  const challengedToday = (pid: string) =>
    duels.filter((d) => d.opponent_id === pid && viennaDate(new Date(d.created_at)) === today && d.status !== 'geweigerd' && d.status !== 'geannuleerd').length
  const [opp, setOpp] = useState('')
  const [title, setTitle] = useState('')
  const [stake, setStake] = useState(2)
  const [showIdeas, setShowIdeas] = useState(false)
  const [cat, setCat] = useState(Object.keys(DUEL_IDEAS)[0])
  function surprise() {
    const pool = ALL_DUEL_IDEAS.filter((x) => x !== title)
    setTitle(pool[Math.floor(Math.random() * pool.length)])
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    try {
      await rpc('create_duel', { p_opponent: opp, p_title: title.trim(), p_stake: stake })
      toast('Uitdaging verstuurd ⚔️')
      onSaved()
      onClose()
    } catch (err) {
      toast(errMsg(err), 'err')
    }
  }
  return (
    <Modal open onClose={onClose} title="Iemand uitdagen">
      <form onSubmit={save} className="space-y-4">
        <label className="block"><span className="label">Tegenstander</span>
          <select className="input" value={opp} onChange={(e) => setOpp(e.target.value)} required>
            <option value="">Kies…</option>
            {participants.filter((p) => p.active && p.id !== meId).map((p) => {
              const full = limit > 0 && challengedToday(p.id) >= limit
              return <option key={p.id} value={p.id} disabled={full}>{p.name}{full ? ' (vandaag al vol)' : ''}</option>
            })}
          </select>
          {limit > 0 && <span className="mt-1 block text-xs text-white/50">Iedereen kan maximaal {limit} keer per dag uitgedaagd worden.</span>}
        </label>
        <div>
          <label className="block"><span className="label">Waar gaat het om?</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} minLength={3} maxLength={150} required placeholder="Verzin zelf iets of kies hieronder een idee" /></label>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-sm flex-1 bg-white/10" onClick={surprise}>🎲 Verras me</button>
            <button type="button" className="btn btn-sm flex-1 bg-white/10" onClick={() => setShowIdeas((v) => !v)}>💡 {showIdeas ? 'Ideeën verbergen' : 'Kies een idee'}</button>
          </div>
          {showIdeas && (
            <div className="mt-3">
              <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
                {Object.keys(DUEL_IDEAS).map((c) => (
                  <button type="button" key={c} onClick={() => setCat(c)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${c === cat ? 'bg-ice-200 text-navy-900' : 'bg-white/10'}`}>{c}</button>
                ))}
              </div>
              <div className="max-h-56 space-y-1.5 overflow-y-auto">
                {DUEL_IDEAS[cat].map((idea) => (
                  <button type="button" key={idea} onClick={() => { setTitle(idea); setShowIdeas(false) }} className={`block w-full rounded-xl px-3 py-2 text-left text-sm ${title === idea ? 'bg-orange-500/30' : 'bg-white/5 hover:bg-white/10'}`}>{idea}</button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div>
          <span className="label">Inzet: {stake} punt{stake === 1 ? '' : 'en'}</span>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} onClick={() => setStake(n)} className={`btn btn-sm flex-1 ${stake === n ? 'bg-orange-500' : 'bg-white/10'}`}>{n}</button>)}
          </div>
        </div>
        <button className="btn-primary w-full">Uitdagen</button>
      </form>
    </Modal>
  )
}
