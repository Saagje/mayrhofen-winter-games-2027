import { useState } from 'react'
import { useLive } from '../../hooks/useLive'
import { supabase, q, errMsg } from '../../lib/supabase'
import type { VoteCategory } from '../../lib/types'
import { Modal, Section, toast } from '../../components/ui'

export function CategoriesAdmin() {
  const data = useLive(['vote_categories'], async () => (await q(supabase.from('vote_categories').select('*').order('sort'))) as VoteCategory[])
  const [edit, setEdit] = useState<Partial<VoteCategory> | null>(null)

  async function toggle(c: VoteCategory) {
    const r = await supabase.from('vote_categories').update({ active: !c.active }).eq('id', c.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!edit?.name?.trim()) return
    const row = { name: edit.name.trim(), emoji: edit.emoji || '🏆', description: edit.description || null, sort: edit.sort ?? 99 }
    const r = edit.id
      ? await supabase.from('vote_categories').update(row).eq('id', edit.id)
      : await supabase.from('vote_categories').insert({ ...row, slug: `cat-${Date.now()}` })
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Categorie opgeslagen')
    setEdit(null)
    data.reload()
  }

  return (
    <Section title="Stemcategorieën" action={<button className="btn-primary btn-sm" onClick={() => setEdit({ emoji: '🏆', sort: (data.data?.length ?? 0) + 1 })}>+ Nieuw</button>}>
      <div className="card divide-y divide-white/5">
        {(data.data ?? []).map((c) => (
          <div key={c.id} className={`flex items-center gap-3 px-4 py-3 ${c.active ? '' : 'opacity-50'}`}>
            <span className="text-2xl">{c.emoji}</span>
            <div className="flex-1">
              <p className="font-semibold">{c.name}</p>
              <p className="text-xs text-white/50">{c.description}</p>
            </div>
            <button className="btn-ghost btn-sm" onClick={() => setEdit(c)}>Bewerken</button>
            <button className={`btn-sm btn ${c.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10'}`} onClick={() => toggle(c)}>{c.active ? 'Actief' : 'Uit'}</button>
          </div>
        ))}
      </div>
      <p className="mt-2 px-1 text-xs text-white/40">Alleen actieve categorieën kunnen aan een nieuwe stemronde worden toegevoegd.</p>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Categorie bewerken' : 'Nieuwe categorie'}>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-[5rem_1fr] gap-3">
            <label className="block"><span className="label">Emoji</span><input className="input text-center" value={edit?.emoji ?? ''} onChange={(e) => setEdit({ ...edit, emoji: e.target.value })} maxLength={4} /></label>
            <label className="block"><span className="label">Naam</span><input className="input" value={edit?.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={40} required /></label>
          </div>
          <label className="block"><span className="label">Omschrijving</span><input className="input" value={edit?.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} maxLength={120} /></label>
          <label className="block"><span className="label">Volgorde</span><input className="input" type="number" value={edit?.sort ?? 0} onChange={(e) => setEdit({ ...edit, sort: Number(e.target.value) })} /></label>
          <button className="btn-primary w-full">Opslaan</button>
        </form>
      </Modal>
    </Section>
  )
}
