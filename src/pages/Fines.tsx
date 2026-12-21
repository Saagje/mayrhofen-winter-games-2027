import { useState } from 'react'
import { PiggyBank, Plus, Trash2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import type { Fine, FineType } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, Tabs, toast, useConfirm } from '../components/ui'
import { euro, parseEuro } from '../lib/format'
import { formatDay, timeAgo } from '../lib/time'

export default function Fines() {
  const { meId, me, participants, byId } = useApp()
  const [tab, setTab] = useState<'lijst' | 'stand'>('lijst')
  const [open, setOpen] = useState(false)
  const confirm = useConfirm()
  const data = useLive(['fines', 'fine_types'], async () => {
    const [f, t] = await Promise.all([q(supabase.from('fines').select('*').order('created_at', { ascending: false })), q(supabase.from('fine_types').select('*').order('sort'))])
    return { fines: f as Fine[], types: t as FineType[] }
  })
  if (!data.data) return <Spinner />
  const { fines, types } = data.data
  const total = fines.reduce((a, f) => a + f.amount_cents, 0)
  const paid = fines.filter((f) => f.paid).reduce((a, f) => a + f.amount_cents, 0)

  async function remove(f: Fine) {
    if (!(await confirm.ask('Deze boete intrekken?'))) return
    const r = await supabase.from('fines').delete().eq('id', f.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function setPaid(f: Fine, v: boolean) {
    const r = await supabase.from('fines').update({ paid: v }).eq('id', f.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function payAll(pid: string) {
    if (!(await confirm.ask(`Alle boetes van ${byId.get(pid)?.name} als betaald markeren?`))) return
    const r = await supabase.from('fines').update({ paid: true }).eq('participant_id', pid).eq('paid', false)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }

  const per = participants
    .filter((p) => p.active)
    .map((p) => {
      const mine = fines.filter((f) => f.participant_id === p.id)
      return { p, n: mine.length, total: mine.reduce((a, f) => a + f.amount_cents, 0), open: mine.filter((f) => !f.paid).reduce((a, f) => a + f.amount_cents, 0) }
    })
    .filter((x) => x.n)
    .sort((a, b) => b.total - a.total)

  return (
    <div>
      {confirm.node}
      <PageHeader title="Boetepot" subtitle="Voor de laatste avond" icon={<PiggyBank className="text-ice-300" />} right={<button className="btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={18} /> Boete</button>} />
      <div className="mb-4 rounded-3xl bg-gradient-to-br from-gold to-orange-500 p-5 text-navy-900">
        <p className="text-sm font-semibold">In de pot</p>
        <p className="h-display text-5xl">{euro(total)}</p>
        <p className="text-sm text-navy-900/80">{fines.length} boete{fines.length === 1 ? '' : 's'} · {euro(paid)} al betaald</p>
      </div>
      <Tabs value={tab} onChange={setTab} options={[{ value: 'lijst', label: 'Alle boetes' }, { value: 'stand', label: 'Per persoon' }]} />
      {tab === 'lijst' &&
        (fines.length === 0 ? (
          <Empty icon="💸" text="Nog geen boetes. Iedereen gedraagt zich voorbeeldig… voorlopig." />
        ) : (
          <div className="card divide-y divide-white/5">
            {fines.map((f) => (
              <div key={f.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar p={byId.get(f.participant_id)} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm"><b>{byId.get(f.participant_id)?.name}</b>: {f.reason}</p>
                  <p className="text-xs text-white/40">{formatDay(f.day)} · door {f.created_by ? byId.get(f.created_by)?.name : '?'} · {timeAgo(f.created_at)}</p>
                </div>
                <div className="text-right">
                  <p className={`font-bold ${f.paid ? 'text-green-400 line-through' : ''}`}>{euro(f.amount_cents)}</p>
                  {me?.is_admin && <button onClick={() => setPaid(f, !f.paid)} className="text-[11px] text-ice-300">{f.paid ? 'onbetaald' : 'betaald'}</button>}
                </div>
                {(f.created_by === meId || me?.is_admin) && <button onClick={() => remove(f)} className="rounded-lg bg-white/10 p-1.5 text-red-300" aria-label="Intrekken"><Trash2 size={14} /></button>}
              </div>
            ))}
          </div>
        ))}
      {tab === 'stand' &&
        (per.length === 0 ? (
          <Empty icon="😇" text="Nog niemand heeft een boete." />
        ) : (
          <div className="card divide-y divide-white/5">
            {per.map(({ p, n, total: t, open: o }) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar p={p} size={34} />
                <div className="flex-1"><p className="font-semibold">{p.name}</p><p className="text-xs text-white/50">{n} boete{n === 1 ? '' : 's'}{o ? ` · nog ${euro(o)} te betalen` : ' · alles betaald'}</p></div>
                <span className="h-display text-lg">{euro(t)}</span>
                {me?.is_admin && o > 0 && <button onClick={() => payAll(p.id)} className="btn btn-sm bg-white/10 text-xs">Betaald</button>}
              </div>
            ))}
          </div>
        ))}
      <p className="mt-4 px-1 text-xs text-white/50">Iedereen kan een boete uitdelen. De beheerder houdt bij wie betaald heeft. De pot gaat naar de laatste avond. 🍻</p>
      {open && <FineForm types={types} onClose={() => setOpen(false)} onSaved={data.reload} />}
    </div>
  )
}

function FineForm({ types, onClose, onSaved }: { types: FineType[]; onClose: () => void; onSaved: () => void }) {
  const { meId, participants } = useApp()
  const [who, setWho] = useState('')
  const [typeId, setTypeId] = useState('')
  const [reason, setReason] = useState('')
  const [amount, setAmount] = useState('')
  const active = types.filter((t) => t.active)
  function pick(id: string) {
    setTypeId(id)
    const t = types.find((x) => x.id === id)
    if (t) {
      setReason(t.name)
      setAmount((t.amount_cents / 100).toFixed(2).replace('.', ','))
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const cents = parseEuro(amount)
    if (cents === null || cents < 0 || cents > 10000) return toast('Vul een bedrag in tot €100', 'err')
    const r = await supabase.from('fines').insert({ participant_id: who, reason: reason.trim(), amount_cents: cents, created_by: meId })
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Boete uitgedeeld 💸')
    onSaved()
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="Boete uitdelen">
      <form onSubmit={save} className="space-y-4">
        <label className="block"><span className="label">Wie?</span>
          <select className="input" value={who} onChange={(e) => setWho(e.target.value)} required>
            <option value="">Kies…</option>
            {participants.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {active.length > 0 && (
          <div>
            <span className="label">Soort boete</span>
            <div className="grid gap-1.5">
              {active.map((t) => (
                <button type="button" key={t.id} onClick={() => pick(t.id)} className={`flex items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm ${typeId === t.id ? 'bg-orange-500' : 'bg-white/5'}`}>
                  <span>{t.emoji}</span><span className="flex-1">{t.name}</span><b>{euro(t.amount_cents)}</b>
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="block"><span className="label">Reden</span><input className="input" value={reason} onChange={(e) => { setReason(e.target.value); setTypeId('') }} minLength={2} maxLength={150} required placeholder="Of verzin zelf iets" /></label>
        <label className="block"><span className="label">Bedrag (€)</span><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="2,00" /></label>
        <button className="btn-primary w-full">Uitdelen</button>
      </form>
    </Modal>
  )
}
