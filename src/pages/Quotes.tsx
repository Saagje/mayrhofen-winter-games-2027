import { useState } from 'react'
import { MessageSquareQuote, Heart, Trash2, Plus } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import type { Quote, QuoteLike } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, Tabs, toast, useConfirm } from '../components/ui'
import { formatDay, timeAgo } from '../lib/time'

export default function Quotes() {
  const { meId, me, participants, byId } = useApp()
  const [sort, setSort] = useState<'nieuw' | 'top'>('nieuw')
  const [open, setOpen] = useState(false)
  const confirm = useConfirm()
  const data = useLive(['quotes', 'quote_likes'], async () => {
    const [qs, ls] = await Promise.all([q(supabase.from('quotes').select('*').order('created_at', { ascending: false })), q(supabase.from('quote_likes').select('*'))])
    return { quotes: qs as Quote[], likes: ls as QuoteLike[] }
  })
  if (!data.data) return <Spinner />
  const likes = (id: string) => data.data!.likes.filter((l) => l.quote_id === id)
  const list = [...data.data.quotes].sort((a, b) => (sort === 'top' ? likes(b.id).length - likes(a.id).length : 0) || b.created_at.localeCompare(a.created_at))

  async function toggleLike(id: string, mine: boolean) {
    const r = mine ? await supabase.from('quote_likes').delete().match({ quote_id: id, participant_id: meId }) : await supabase.from('quote_likes').insert({ quote_id: id, participant_id: meId })
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function remove(x: Quote) {
    if (!(await confirm.ask('Deze uitspraak verwijderen?'))) return
    const r = await supabase.from('quotes').delete().eq('id', x.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }

  return (
    <div>
      {confirm.node}
      <PageHeader title="Quote van de Piste" subtitle="Het gouden boekje" icon={<MessageSquareQuote className="text-ice-300" />} right={<button className="btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={18} /> Noteer</button>} />
      <Tabs value={sort} onChange={setSort} options={[{ value: 'nieuw', label: 'Nieuwste' }, { value: 'top', label: 'Meeste likes' }]} />
      {list.length === 0 ? (
        <Empty icon="💬" text="Nog geen uitspraken. Hoorde je iets moois of grappigs? Noteer het!" />
      ) : (
        <div className="grid gap-3">
          {list.map((x) => {
            const ls = likes(x.id)
            const mine = ls.some((l) => l.participant_id === meId)
            const speaker = x.speaker_id ? byId.get(x.speaker_id) : null
            return (
              <div key={x.id} className="card animate-fade p-4">
                <p className="h-display text-xl leading-snug">“{x.quote}”</p>
                {x.context && <p className="mt-1 text-sm italic text-white/50">{x.context}</p>}
                <div className="mt-3 flex items-center gap-2">
                  {speaker ? <><Avatar p={speaker} size={28} /><span className="text-sm font-semibold">— {speaker.name}</span></> : <span className="text-sm text-white/50">— onbekend</span>}
                  <span className="ml-auto text-xs text-white/40">{formatDay(x.day)} · door {byId.get(x.added_by)?.name} · {timeAgo(x.created_at)}</span>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <button onClick={() => toggleLike(x.id, mine)} className={`btn btn-sm ${mine ? 'bg-orange-500' : 'bg-white/10'}`}><Heart size={15} className={mine ? 'fill-white' : ''} /> {ls.length}</button>
                  {(x.added_by === meId || me?.is_admin) && <button onClick={() => remove(x)} className="btn btn-sm bg-white/10 text-red-300" aria-label="Verwijderen"><Trash2 size={15} /></button>}
                </div>
              </div>
            )
          })}
        </div>
      )}
      {open && <QuoteForm participants={participants} onClose={() => setOpen(false)} onSaved={data.reload} />}
    </div>
  )
}

function QuoteForm({ participants, onClose, onSaved }: { participants: ReturnType<typeof useApp>['participants']; onClose: () => void; onSaved: () => void }) {
  const { meId } = useApp()
  const [quote, setQuote] = useState('')
  const [speaker, setSpeaker] = useState('')
  const [context, setContext] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const r = await supabase.from('quotes').insert({ quote: quote.trim().replace(/^["“]|["”]$/g, ''), speaker_id: speaker || null, context: context.trim() || null, added_by: meId })
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Uitspraak genoteerd 💬')
    onSaved()
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="Uitspraak noteren">
      <form onSubmit={save} className="space-y-4">
        <label className="block"><span className="label">Uitspraak</span><textarea className="input min-h-24" value={quote} onChange={(e) => setQuote(e.target.value)} maxLength={300} required minLength={2} placeholder="Wat werd er gezegd?" /></label>
        <label className="block"><span className="label">Wie zei het?</span>
          <select className="input" value={speaker} onChange={(e) => setSpeaker(e.target.value)}>
            <option value="">Onbekend / iemand anders</option>
            {participants.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="block"><span className="label">Context (optioneel)</span><input className="input" value={context} onChange={(e) => setContext(e.target.value)} maxLength={150} placeholder="Bv. bovenaan de zwarte piste, na 4 Jägerbombs" /></label>
        <button className="btn-primary w-full">Opslaan</button>
      </form>
    </Modal>
  )
}
