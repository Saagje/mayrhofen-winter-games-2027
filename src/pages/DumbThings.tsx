import { useEffect, useState } from 'react'
import { Plus, Trash2, Lock } from 'lucide-react'
import confetti from 'canvas-confetti'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { DumbThing } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, medalFor, toast, useConfirm } from '../components/ui'
import { formatDay, timeAgo } from '../lib/time'

type Res = { dumb_thing_id: string; votes: number }

export default function DumbThings() {
  const { meId, me, participants, byId, settings } = useApp()
  const status = settings?.dumb_voting ?? 'dicht'
  const [open, setOpen] = useState(false)
  const [myVote, setMyVote] = useState<string | null>(null)
  const [count, setCount] = useState(0)
  const [results, setResults] = useState<Res[]>([])
  const confirm = useConfirm()
  const data = useLive(['dumb_things'], async () => (await q(supabase.from('dumb_things').select('*').order('created_at', { ascending: false }))) as DumbThing[])

  async function loadVote() {
    const [v, c, r] = await Promise.all([rpc<string | null>('my_dumb_vote'), rpc<number>('dumb_vote_count'), rpc<Res[]>('dumb_results')])
    setMyVote(v)
    setCount(c)
    setResults(r)
  }
  useEffect(() => {
    loadVote().catch(() => {})
    if (status === 'open') {
      const t = window.setInterval(() => loadVote().catch(() => {}), 15_000)
      return () => window.clearInterval(t)
    }
  }, [status])
  useEffect(() => {
    if (status === 'gepubliceerd' && results.length) confetti({ particleCount: 120, spread: 80, origin: { y: 0.4 }, colors: ['#ff7a1a', '#f6c544', '#9dd7f2'] })
  }, [status, results.length])

  if (!data.data) return <Spinner />
  const items = data.data

  async function vote(item: DumbThing) {
    if (!(await confirm.ask(`Stem op: “${item.description}”? Je hebt maar één stem en kunt die niet wijzigen.`))) return
    try {
      await rpc('cast_dumb_vote', { p_item: item.id })
      toast('Gestemd 🤦')
      loadVote()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }
  async function remove(item: DumbThing) {
    if (!(await confirm.ask('Dit domme ding verwijderen?'))) return
    const r = await supabase.from('dumb_things').delete().eq('id', item.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }

  const votesFor = (id: string) => results.find((r) => r.dumb_thing_id === id)?.votes ?? 0
  const ranked = [...items].map((i) => ({ i, v: votesFor(i.id) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
  const placeOf = (v: number) => 1 + ranked.filter((x) => x.v > v).length
  const active = participants.filter((p) => p.active).length

  return (
    <div>
      {confirm.node}
      <PageHeader title="Domme dingen" subtitle="De lijst der schande" icon={<span className="text-3xl">🤦</span>} right={status === 'dicht' && <button className="btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={18} /> Toevoegen</button>} />

      {status === 'dicht' && <p className="mb-4 px-1 text-sm text-white/60">Iets doms gezien (of zelf gedaan)? Zet het op de lijst! Aan het eind van de vakantie stemt iedereen op de domste actie van de week.</p>}
      {status === 'open' && (
        <div className="mb-4 rounded-3xl bg-gradient-to-r from-orange-500 to-orange-600 p-4">
          <p className="h-display text-xl">De stemming is geopend! 🗳️</p>
          <p className="text-sm text-white/85">{myVote ? 'Je hebt gestemd. Wacht op de uitslag…' : 'Tik op “Stem” bij het domste ding van de vakantie. Eén stem per persoon, niet op je eigen actie.'}</p>
          <p className="mt-1 text-xs text-white/80">{count} van {active} hebben gestemd</p>
        </div>
      )}
      {status === 'gesloten' && <div className="card mb-4 flex items-center gap-2 p-4 text-sm"><Lock size={16} /> Stemming gesloten. De uitslag wordt zo bekendgemaakt…</div>}

      {status === 'gepubliceerd' && ranked.length > 0 && (
        <div className="mb-5">
          <h2 className="mb-2 px-1 text-sm font-bold uppercase tracking-wider text-ice-200">🏆 Domste actie van de vakantie</h2>
          <div className="grid gap-2">
            {ranked.filter((x) => placeOf(x.v) <= 3).map(({ i, v }) => {
              const pl = placeOf(v)
              return (
                <div key={i.id} className={`animate-pop rounded-3xl border p-4 ${pl === 1 ? 'border-gold/60 bg-gold/15' : pl === 2 ? 'border-silver/40 bg-silver/10' : 'border-bronze/50 bg-bronze/10'}`}>
                  <div className="flex items-start gap-3">
                    <span className="text-3xl">{medalFor(pl)}</span>
                    <div className="flex-1">
                      <p className={`font-bold ${pl === 1 ? 'text-lg' : ''}`}>{i.description}</p>
                      {i.participant_id && <p className="mt-1 flex items-center gap-1.5 text-sm text-white/70"><Avatar p={byId.get(i.participant_id)} size={20} /> {byId.get(i.participant_id)?.name}</p>}
                    </div>
                    <span className="font-bold">{v} stem{v === 1 ? '' : 'men'}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <Empty icon="🤦" text="Nog niemand heeft iets doms gedaan. Nog niet…" />
      ) : (
        <div className="grid gap-2">
          {items.map((i) => {
            const who = i.participant_id ? byId.get(i.participant_id) : null
            const own = i.participant_id === meId
            return (
              <div key={i.id} className={`card p-4 ${myVote === i.id ? 'outline outline-2 outline-orange-500' : ''}`}>
                <p className="font-semibold">{i.description}</p>
                <div className="mt-2 flex items-center gap-2 text-xs text-white/50">
                  {who && <><Avatar p={who} size={20} /><span className="font-semibold text-white/80">{who.name}</span> ·</>}
                  <span>{formatDay(i.day)} · door {byId.get(i.added_by)?.name} · {timeAgo(i.created_at)}</span>
                  <div className="ml-auto flex gap-1">
                    {status === 'open' && !myVote && !own && <button onClick={() => vote(i)} className="btn btn-sm bg-orange-500">Stem</button>}
                    {myVote === i.id && <span className="chip bg-orange-500/20 text-orange-300">Jouw stem</span>}
                    {status === 'dicht' && (i.added_by === meId || me?.is_admin) && <button onClick={() => remove(i)} className="rounded-lg bg-white/10 p-1.5 text-red-300" aria-label="Verwijderen"><Trash2 size={14} /></button>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {open && <DumbForm onClose={() => setOpen(false)} onSaved={data.reload} />}
    </div>
  )
}

function DumbForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { meId, participants } = useApp()
  const [desc, setDesc] = useState('')
  const [who, setWho] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const r = await supabase.from('dumb_things').insert({ description: desc.trim(), participant_id: who || null, added_by: meId })
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Op de lijst gezet 🤦')
    onSaved()
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="Dom ding toevoegen">
      <form onSubmit={save} className="space-y-4">
        <label className="block"><span className="label">Wat gebeurde er?</span><textarea className="input min-h-24" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={300} minLength={3} required placeholder="Bv. Liet zijn skipas in de broek in de wasmachine zitten" /></label>
        <label className="block"><span className="label">Wie was het?</span>
          <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Groepsactie / zeg ik liever niet</option>
            {participants.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button className="btn-primary w-full">Toevoegen</button>
      </form>
    </Modal>
  )
}
