import { useState } from 'react'
import { Backpack, Plus, Trash2, Check } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import { PageHeader, Spinner, toast, useConfirm } from '../components/ui'

export type PackingItem = { id: string; text: string; category: string; sort: number; active: boolean }

export function usePacking(meId: string | null) {
  return useLive(['packing_items', 'packing_checks'], async () => {
    if (!meId) return { items: [] as PackingItem[], checked: new Set<string>() }
    const [items, checks] = await Promise.all([
      q(supabase.from('packing_items').select('*').eq('active', true).order('sort')),
      q(supabase.from('packing_checks').select('item_id').eq('participant_id', meId ?? '')),
    ])
    return { items: items as PackingItem[], checked: new Set((checks as { item_id: string }[]).map((c) => c.item_id)) }
  }, [meId])
}

export default function Packing() {
  const { me, meId } = useApp()
  const data = usePacking(meId)
  const confirm = useConfirm()
  const [text, setText] = useState('')
  const [cat, setCat] = useState('Overig')
  const [optimistic, setOptimistic] = useState<Map<string, boolean>>(new Map())
  if (!data.data) return <Spinner />
  const { items } = data.data
  const isChecked = (id: string) => optimistic.get(id) ?? data.data!.checked.has(id)
  const done = items.filter((i) => isChecked(i.id)).length
  const cats = [...new Set(items.map((i) => i.category))]
  const admin = !!me?.is_admin

  async function toggle(id: string) {
    const on = !isChecked(id)
    setOptimistic(new Map(optimistic).set(id, on))
    const r = on
      ? await supabase.from('packing_checks').insert({ participant_id: meId, item_id: id })
      : await supabase.from('packing_checks').delete().match({ participant_id: meId, item_id: id })
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (text.trim().length < 2) return
    const r = await supabase.from('packing_items').insert({ text: text.trim(), category: cat.trim() || 'Overig', sort: (items.at(-1)?.sort ?? 0) + 1 })
    if (r.error) return toast(errMsg(r.error), 'err')
    setText('')
  }
  async function remove(x: PackingItem) {
    if (!(await confirm.ask(`“${x.text}” van de paklijst halen (voor iedereen)?`))) return
    const r = await supabase.from('packing_items').update({ active: false }).eq('id', x.id)
    if (r.error) toast(errMsg(r.error), 'err')
  }

  return (
    <div>
      {confirm.node}
      <PageHeader title="Paklijst" subtitle="Vink af wat in je tas zit" icon={<Backpack className="text-ice-300" />} />
      <div className="card mb-4 p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <p className="font-semibold">{done === items.length && items.length ? 'Alles ingepakt! 🎉' : 'Ingepakt'}</p>
          <p className="h-display text-2xl text-orange-400">{done}/{items.length}</p>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-ice-400 transition-all" style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} /></div>
        <p className="mt-2 text-xs text-white/40">Je vinkjes zijn alleen voor jou.</p>
      </div>
      {cats.map((c) => (
        <div key={c} className="mb-4">
          <h2 className="mb-2 px-1 text-sm font-bold uppercase tracking-wider text-ice-200">{c}</h2>
          <div className="card divide-y divide-white/5">
            {items.filter((i) => i.category === c).map((i) => {
              const on = isChecked(i.id)
              return (
                <div key={i.id} className="flex items-center gap-3 px-4 py-3">
                  <button onClick={() => toggle(i.id)} className="flex flex-1 items-center gap-3 text-left" aria-pressed={on}>
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg border-2 ${on ? 'border-emerald-400 bg-emerald-500 text-white' : 'border-white/30'}`}>{on && <Check size={14} strokeWidth={3} />}</span>
                    <span className={on ? 'text-white/40 line-through' : ''}>{i.text}</span>
                  </button>
                  {admin && <button className="rounded-lg bg-white/10 p-1.5 text-red-300" onClick={() => remove(i)} aria-label="Verwijderen"><Trash2 size={14} /></button>}
                </div>
              )
            })}
          </div>
        </div>
      ))}
      {admin && (
        <form onSubmit={add} className="card space-y-2 p-4">
          <p className="text-sm font-semibold">Toevoegen (voor iedereen)</p>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Bijv. Skipas-voucher" maxLength={80} />
          <div className="flex gap-2">
            <input className="input" list="pak-cats" value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Categorie" maxLength={30} />
            <datalist id="pak-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
            <button className="btn-primary shrink-0"><Plus size={18} /></button>
          </div>
        </form>
      )}
    </div>
  )
}
