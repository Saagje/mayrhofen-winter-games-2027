import { useState } from 'react'
import { Info as InfoIcon, Pencil, Plus, Trash2, ExternalLink } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import type { TripInfo } from '../lib/types'
import { EmergencyCard } from '../components/Emergency'
import { Empty, Modal, PageHeader, Spinner, toast, useConfirm } from '../components/ui'

export default function Info() {
  const { me } = useApp()
  const [edit, setEdit] = useState<Partial<TripInfo> | null>(null)
  const confirm = useConfirm()
  const data = useLive(['trip_info'], async () => (await q(supabase.from('trip_info').select('*').order('sort'))) as TripInfo[])
  if (!data.data) return <Spinner />
  const admin = !!me?.is_admin

  async function remove(x: TripInfo) {
    if (!(await confirm.ask(`“${x.title}” verwijderen?`))) return
    const r = await supabase.from('trip_info').delete().eq('id', x.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }

  return (
    <div>
      {confirm.node}
      <PageHeader title="Reisinfo" subtitle="Alles wat je moet weten" icon={<InfoIcon className="text-ice-300" />} right={admin && <button className="btn-primary btn-sm" onClick={() => setEdit({ emoji: 'ℹ️', sort: data.data!.length + 1 })}><Plus size={18} /> Blok</button>} />
      <EmergencyCard />
      {data.data.length === 0 ? (
        <Empty icon="ℹ️" text="Nog geen reisinformatie." />
      ) : (
        <div className="grid gap-3">
          {data.data.map((x) => (
            <div key={x.id} className="card p-4">
              <div className="flex items-start gap-3">
                <span className="text-3xl">{x.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{x.title}</p>
                  {x.body && <p className="mt-1 whitespace-pre-line text-sm text-white/75">{x.body}</p>}
                  {x.link && (
                    <a href={x.link} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm text-orange-400">
                      {x.link.startsWith('tel:') ? `Bel ${x.link.slice(4)}` : 'Openen'} <ExternalLink size={14} />
                    </a>
                  )}
                </div>
                {admin && (
                  <div className="flex gap-1">
                    <button className="rounded-lg bg-white/10 p-1.5" onClick={() => setEdit(x)} aria-label="Bewerken"><Pencil size={14} /></button>
                    <button className="rounded-lg bg-white/10 p-1.5 text-red-300" onClick={() => remove(x)} aria-label="Verwijderen"><Trash2 size={14} /></button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {admin && <p className="mt-3 px-1 text-xs text-white/40">Als beheerder kun je blokken toevoegen en aanpassen, bv. het adres van het verblijf en het wifi-wachtwoord.</p>}
      {edit && <InfoForm x={edit} onClose={() => setEdit(null)} onSaved={data.reload} />}
    </div>
  )
}

function InfoForm({ x, onClose, onSaved }: { x: Partial<TripInfo>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ emoji: x.emoji ?? 'ℹ️', title: x.title ?? '', body: x.body ?? '', link: x.link ?? '', sort: x.sort ?? 0 })
  async function save(e: React.FormEvent) {
    e.preventDefault()
    let link = f.link.trim() || null
    if (link && !/^(https?:\/\/|tel:|mailto:)/.test(link)) link = /^[+\d\s]+$/.test(link) ? `tel:${link.replace(/\s/g, '')}` : `https://${link}`
    const row = { emoji: f.emoji || 'ℹ️', title: f.title.trim(), body: f.body.trim() || null, link, sort: f.sort, updated_at: new Date().toISOString() }
    const r = x.id ? await supabase.from('trip_info').update(row).eq('id', x.id) : await supabase.from('trip_info').insert(row)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Opgeslagen')
    onSaved()
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={x.id ? 'Blok bewerken' : 'Nieuw blok'}>
      <form onSubmit={save} className="space-y-3">
        <div className="flex gap-2">
          <input className="input w-16 text-center text-xl" value={f.emoji} onChange={(e) => setF({ ...f, emoji: e.target.value })} maxLength={4} aria-label="Emoji" />
          <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Titel" required minLength={2} maxLength={80} />
        </div>
        <textarea className="input min-h-32" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="Tekst" maxLength={2000} />
        <input className="input" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="Link of telefoonnummer (optioneel)" />
        <label className="block"><span className="label">Volgorde</span><input type="number" className="input" value={f.sort} onChange={(e) => setF({ ...f, sort: Number(e.target.value) })} /></label>
        <button className="btn-primary w-full">Opslaan</button>
      </form>
    </Modal>
  )
}
