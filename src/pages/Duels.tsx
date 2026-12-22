import { useEffect, useState } from 'react'
import { Swords, Plus } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { Duel, DuelVote } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, Tabs, toast, useConfirm } from '../components/ui'
import { timeAgo, viennaDate } from '../lib/time'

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
      <p className="mb-3 px-1 text-sm text-white/60">Elke ochtend loot de app voor iedereen een duel van de dag. Je kunt ook zelf iemand uitdagen; de app loot dan wat jullie gaan doen. De verliezer tikt op “Ik heb verloren” (of de groep stemt bij onenigheid), de winnaar pakt 5 punten af en de verliezer draait automatisch één keer aan het challenge rad 🎡.</p>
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
                {d.daily_day && <p className="mb-1 text-xs font-bold uppercase tracking-wider text-orange-300">⚔️ Duel van de dag</p>}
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
                    <button className="btn-ghost btn-sm flex-1" onClick={async () => (await confirm.ask(`Geef je toe dat je verloren hebt? ${byId.get(meId === d.challenger_id ? d.opponent_id : d.challenger_id)?.name ?? 'De ander'} krijgt dan meteen ${d.stake} punten, jij verliest er ${d.stake} en je draait automatisch aan het rad.`)) && call('concede_duel', { p_duel: d.id }, 'Sportief! Duel afgerond 🏳️')}>Ik heb verloren 🏳️</button>
                  )}
                  {d.status === 'geaccepteerd' && (iAmIn || me?.is_admin) && (
                    <button className="btn-primary btn-sm flex-1 flex-col gap-0! leading-tight" onClick={async () => (await confirm.ask(`Duel afronden? De stand is ${va}–${vb}.`)) && call('close_duel', { p_duel: d.id }, 'Duel afgerond')}><span>Afronden</span><span className="text-xs font-semibold opacity-80">({va}–{vb})</span></button>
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
  // De titel komt altijd uit de ideeënlijst: één keer loten, en maximaal 2 keer opnieuw.
  const ideas = useLive(['duel_ideas'], async () => ((await q(supabase.from('duel_ideas').select('text').eq('active', true))) as { text: string }[]).map((x) => x.text))
  // Opnieuw loten: 2 keer per dag (onthouden op dit toestel, ook als je het venster sluit).
  const redrawKey = `mwg-duel-loten-${viennaDate()}`
  const [redraws, setRedrawsState] = useState(() => Number(localStorage.getItem(redrawKey) ?? 2))
  const setRedraws = (f: (n: number) => number) =>
    setRedrawsState((n) => {
      const v = f(n)
      localStorage.setItem(redrawKey, String(v))
      return v
    })
  function draw(first = false) {
    const pool = (ideas.data ?? []).filter((x) => x !== title)
    if (!pool.length) return
    setTitle(pool[Math.floor(Math.random() * pool.length)])
    if (!first) setRedraws((n) => n - 1)
  }
  useEffect(() => {
    if (ideas.data && !title) draw(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideas.data])
  async function save(e: React.FormEvent) {
    e.preventDefault()
    try {
      await rpc('create_duel', { p_opponent: opp, p_title: title.trim(), p_stake: 5 })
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
          <span className="label">Het duel 🎲</span>
          <div className="rounded-2xl bg-orange-500/15 p-4 text-center text-lg font-bold">{title || 'Loten…'}</div>
          <button type="button" className="btn btn-sm mt-2 w-full bg-white/10" disabled={redraws <= 0 || !title} onClick={() => draw()}>
            {redraws > 0 ? `🎲 Nog een keer loten (nog ${redraws}× vandaag)` : 'Vandaag geen loten meer over'}
          </button>
        </div>
        <p className="rounded-2xl bg-white/5 p-3 text-sm text-white/70">Inzet: <b className="text-orange-400">5 punten</b>. De winnaar pakt ze af van de verliezer.</p>
        <button className="btn-primary w-full" disabled={!title}>Uitdagen</button>
      </form>
    </Modal>
  )
}
