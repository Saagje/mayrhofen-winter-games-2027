import { useState } from 'react'
import { Wallet, Plus, Pencil, Trash2, Copy, ArrowRight } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { Expense, ExpenseShare } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, Tabs, toast, useConfirm } from '../components/ui'
import { ParticipantPicker } from '../components/ParticipantPicker'
import { computeBalances, settle } from '../lib/settle'
import { euro, parseEuro } from '../lib/format'
import { formatDay } from '../lib/time'

export default function Expenses() {
  const { meId, me, participants, byId, today } = useApp()
  const [tab, setTab] = useState<'lijst' | 'saldo' | 'afrekening'>('lijst')
  const [edit, setEdit] = useState<Expense | 'new' | null>(null)
  const confirm = useConfirm()
  const data = useLive(['expenses', 'expense_shares'], async () => {
    const [e, s] = await Promise.all([q(supabase.from('expenses').select('*').order('day', { ascending: false }).order('created_at', { ascending: false })), q(supabase.from('expense_shares').select('*'))])
    return { expenses: e as Expense[], shares: s as ExpenseShare[] }
  })
  if (!data.data) return <Spinner />
  const { expenses, shares } = data.data
  const ids = participants.map((p) => p.id)
  const balances = computeBalances(ids, expenses, shares)
  const transfers = settle(balances)
  const total = expenses.reduce((a, e) => a + e.amount_cents, 0)
  const myBal = balances.find((b) => b.participant_id === meId)

  async function remove(e: Expense) {
    if (!(await confirm.ask(`“${e.description}” (${euro(e.amount_cents)}) verwijderen?`))) return
    try {
      await rpc('delete_expense', { p_id: e.id })
      toast('Uitgave verwijderd')
      data.reload()
    } catch (err) {
      toast(errMsg(err), 'err')
    }
  }

  function copySettlement() {
    const lines = [
      '🏔️ Mayrhofen Winter Games 2027 — Eindafrekening',
      `Totaal uitgegeven: ${euro(total)}`,
      '',
      ...transfers.map((t) => `• ${byId.get(t.from)?.name} → ${byId.get(t.to)?.name}: ${euro(t.cents)}`),
    ]
    navigator.clipboard.writeText(lines.join('\n')).then(() => toast('Gekopieerd — plak het in WhatsApp!'), () => toast('Kopiëren mislukt', 'err'))
  }

  return (
    <div>
      {confirm.node}
      <PageHeader title="Uitgaven" subtitle="Samen betalen" icon={<Wallet className="text-ice-300" />} right={<button className="btn-primary btn-sm" onClick={() => setEdit('new')}><Plus size={18} /> Uitgave</button>} />
      <div className="card mb-4 grid grid-cols-2 p-4 text-center">
        <div>
          <p className="text-xs text-ice-300">Totaal groep</p>
          <p className="h-display text-2xl">{euro(total)}</p>
        </div>
        <div>
          <p className="text-xs text-ice-300">Mijn saldo</p>
          <p className={`h-display text-2xl ${(myBal?.balance ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{euro(myBal?.balance ?? 0)}</p>
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} options={[{ value: 'lijst', label: 'Uitgaven' }, { value: 'saldo', label: 'Saldo' }, { value: 'afrekening', label: 'Wie betaalt wie' }]} />

      {tab === 'lijst' &&
        (expenses.length === 0 ? (
          <Empty icon="💶" text="Nog geen uitgaven. Voeg de eerste toe!" />
        ) : (
          <div className="grid gap-2">
            {expenses.map((e) => {
              const sh = shares.filter((s) => s.expense_id === e.id)
              const mine = sh.find((s) => s.participant_id === meId)
              const canEdit = e.created_by === meId || me?.is_admin
              return (
                <div key={e.id} className="card flex items-center gap-3 p-3">
                  <Avatar p={byId.get(e.paid_by)} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{e.description}</p>
                    <p className="text-xs text-white/50">{byId.get(e.paid_by)?.name} betaalde · {formatDay(e.day)} · {sh.length} pers.</p>
                    {mine && <p className="text-xs text-ice-300">Jouw deel: {euro(mine.share_cents)}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{euro(e.amount_cents)}</p>
                    {canEdit && (
                      <div className="mt-1 flex justify-end gap-1">
                        <button onClick={() => setEdit(e)} className="rounded-lg bg-white/10 p-1.5" aria-label="Wijzigen"><Pencil size={14} /></button>
                        <button onClick={() => remove(e)} className="rounded-lg bg-white/10 p-1.5 text-red-300" aria-label="Verwijderen"><Trash2 size={14} /></button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ))}

      {tab === 'saldo' && (
        <div className="card divide-y divide-white/5">
          {balances
            .filter((b) => byId.get(b.participant_id)?.active || b.paid || b.share)
            .sort((a, b) => b.balance - a.balance)
            .map((b) => (
              <div key={b.participant_id} className="flex items-center gap-3 px-4 py-3">
                <Avatar p={byId.get(b.participant_id)} size={34} />
                <div className="flex-1">
                  <p className="font-semibold">{byId.get(b.participant_id)?.name}</p>
                  <p className="text-xs text-white/50">Betaald {euro(b.paid)} · Aandeel {euro(b.share)}</p>
                </div>
                <span className={`font-bold ${b.balance > 0 ? 'text-emerald-400' : b.balance < 0 ? 'text-red-400' : 'text-white/50'}`}>{b.balance > 0 ? '+' : ''}{euro(b.balance)}</span>
              </div>
            ))}
        </div>
      )}

      {tab === 'afrekening' && (
        <>
          {transfers.length === 0 ? (
            <Empty icon="🤝" text="Iedereen staat quitte. Niets te verrekenen!" />
          ) : (
            <div className="card mb-3 divide-y divide-white/5">
              {transfers.map((t, i) => (
                <div key={i} className={`flex items-center gap-2 px-4 py-3 ${t.from === meId || t.to === meId ? 'bg-orange-500/10' : ''}`}>
                  <Avatar p={byId.get(t.from)} size={30} />
                  <span className="text-sm font-semibold">{byId.get(t.from)?.name}</span>
                  <ArrowRight size={16} className="text-white/40" />
                  <Avatar p={byId.get(t.to)} size={30} />
                  <span className="flex-1 text-sm font-semibold">{byId.get(t.to)?.name}</span>
                  <span className="font-bold text-orange-400">{euro(t.cents)}</span>
                </div>
              ))}
            </div>
          )}
          <button className="btn-ghost w-full" onClick={copySettlement} disabled={!transfers.length}><Copy size={16} /> Eindafrekening kopiëren</button>
          <p className="mt-2 text-center text-xs text-white/40">Berekend met zo min mogelijk overboekingen.</p>
        </>
      )}

      {edit && <ExpenseForm expense={edit === 'new' ? null : edit} shares={shares} today={today} onClose={() => setEdit(null)} onSaved={data.reload} />}
    </div>
  )
}

function ExpenseForm({ expense, shares, today, onClose, onSaved }: { expense: Expense | null; shares: ExpenseShare[]; today: string; onClose: () => void; onSaved: () => void }) {
  const { meId, participants, days } = useApp()
  const active = participants.filter((p) => p.active)
  const [desc, setDesc] = useState(expense?.description ?? '')
  const [amount, setAmount] = useState(expense ? (expense.amount_cents / 100).toFixed(2).replace('.', ',') : '')
  const [paidBy, setPaidBy] = useState(expense?.paid_by ?? meId!)
  const [who, setWho] = useState<string[]>(expense ? shares.filter((s) => s.expense_id === expense.id).map((s) => s.participant_id) : active.map((p) => p.id))
  const [day, setDay] = useState(expense?.day ?? today)
  const [busy, setBusy] = useState(false)
  const cents = parseEuro(amount)
  const per = cents && who.length ? cents / who.length : 0
  const dayOptions = [...new Set([...days, day])].sort()

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!desc.trim()) return toast('Vul een omschrijving in', 'err')
    if (!cents) return toast('Vul een geldig bedrag in, bijv. 24,50', 'err')
    if (!who.length) return toast('Kies voor wie de uitgave is', 'err')
    setBusy(true)
    try {
      await rpc('save_expense', { p_id: expense?.id ?? null, p_description: desc, p_amount_cents: cents, p_paid_by: paidBy, p_participants: who, p_day: day })
      toast('Uitgave opgeslagen 💶')
      onSaved()
      onClose()
    } catch (err) {
      toast(errMsg(err), 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={expense ? 'Uitgave wijzigen' : 'Nieuwe uitgave'}>
      <form onSubmit={save} className="space-y-4">
        <label className="block"><span className="label">Omschrijving</span><input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Bv. Boodschappen Spar" maxLength={120} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">Bedrag (€)</span><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" /></label>
          <label className="block"><span className="label">Datum</span>
            <select className="input" value={day} onChange={(e) => setDay(e.target.value)}>
              {dayOptions.map((d) => <option key={d} value={d}>{formatDay(d)}</option>)}
            </select>
          </label>
        </div>
        <label className="block"><span className="label">Betaald door</span>
          <select className="input" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            {active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="label mb-0!">Voor wie? ({who.length})</span>
            <div className="flex gap-2 text-xs">
              <button type="button" className="text-ice-300" onClick={() => setWho(active.map((p) => p.id))}>Iedereen</button>
              <button type="button" className="text-ice-300" onClick={() => setWho([])}>Niemand</button>
            </div>
          </div>
          <ParticipantPicker multi participants={participants} selected={who} onToggle={(id) => setWho(who.includes(id) ? who.filter((x) => x !== id) : [...who, id])} />
        </div>
        {per > 0 && <p className="text-center text-sm text-ice-200">≈ {euro(Math.round(per))} per persoon</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
      </form>
    </Modal>
  )
}
