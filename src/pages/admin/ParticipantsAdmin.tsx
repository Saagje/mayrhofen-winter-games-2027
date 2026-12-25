import { useRef, useState } from 'react'
import { KeyRound, Plus, Camera, Copy, Trash2 } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, rpc, errMsg } from '../../lib/supabase'
import { compressAvatar } from '../../lib/images'
import type { Participant } from '../../lib/types'
import { Avatar, Modal, Section, toast, useConfirm } from '../../components/ui'
import { timeAgo, formatDateTime } from '../../lib/time'

type PinRow = { participant_id: string; name: string; pin: string | null; created_at: string | null; devices: number; locked_until: string | null; last_active: string | null }

export function ParticipantsAdmin() {
  const { participants, meId } = useApp()
  const [edit, setEdit] = useState<Participant | null>(null)
  const [newName, setNewName] = useState('')
  const [shownPin, setShownPin] = useState<{ name: string; pin: string } | null>(null)
  const confirm = useConfirm()
  const pins = useLive(['participants'], () => rpc<PinRow[]>('admin_pin_overview'))

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim()) return
    try {
      const r = await rpc<{ id: string; pin: string }>('admin_add_participant', { p_name: newName.trim() })
      setShownPin({ name: newName.trim(), pin: r.pin })
      setNewName('')
      pins.reload()
    } catch (err) {
      toast(errMsg(err), 'err')
    }
  }
  async function resetPin(p: Participant) {
    if (!(await confirm.ask(`Nieuwe pincode maken voor ${p.name}? Alle apparaten van ${p.name} worden uitgelogd.`))) return
    try {
      const pin = await rpc<string>('admin_set_pin', { p_participant: p.id, p_pin: null })
      setShownPin({ name: p.name, pin })
      pins.reload()
    } catch (err) {
      toast(errMsg(err), 'err')
    }
  }
  async function clearPins() {
    if (!(await confirm.ask('De lijst met uit te delen pincodes wissen? De pincodes blijven gewoon werken, maar zijn daarna niet meer zichtbaar.'))) return
    await rpc('admin_clear_pin_overview').catch((e) => toast(errMsg(e), 'err'))
    pins.reload()
  }
  function copyPins() {
    const rows = (pins.data ?? []).filter((r) => r.pin)
    const text = ['🔐 Pincodes Mayrhofen Winter Games 2027', `Link: ${window.location.origin}`, '', ...rows.map((r) => `${r.name}: ${r.pin}`)].join('\n')
    navigator.clipboard.writeText(text).then(() => toast('Gekopieerd'), () => toast('Kopiëren mislukt', 'err'))
  }

  return (
    <div>
      {confirm.node}
      <Section title="Deelnemers">
        <div className="card divide-y divide-white/5">
          {participants.map((p) => {
            const pr = pins.data?.find((x) => x.participant_id === p.id)
            return (
              <div key={p.id} className={`flex items-center gap-3 px-3 py-2.5 ${p.active ? '' : 'opacity-50'}`}>
                <Avatar p={p} size={38} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.slot}. {p.name} {p.is_admin && <span className="chip ml-1 bg-orange-500/20 text-orange-300">beheer</span>} {!p.active && <span className="chip ml-1 bg-white/10">inactief</span>}</p>
                  <p className="text-xs text-white/50">
                    {pr ? (pr.last_active ? `Laatst actief ${timeAgo(pr.last_active)}` : 'Nog nooit ingelogd') : ''}
                    {pr?.locked_until && new Date(pr.locked_until) > new Date() ? ` · geblokkeerd tot ${formatDateTime(pr.locked_until)}` : ''}
                  </p>
                </div>
                <button className="btn-ghost btn-sm" onClick={() => setEdit(p)}>Bewerken</button>
                <button className="btn-ghost btn-sm" onClick={() => resetPin(p)} aria-label="Pincode resetten"><KeyRound size={16} /></button>
              </div>
            )
          })}
        </div>
        <form onSubmit={add} className="mt-3 flex gap-2">
          <input className="input" placeholder="Naam nieuwe deelnemer" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} />
          <button className="btn-primary"><Plus size={18} /></button>
        </form>
      </Section>

      <Section title="Pincodes om uit te delen" action={<div className="flex gap-2"><button className="btn-ghost btn-sm" onClick={copyPins}><Copy size={14} /> Kopieer</button><button className="btn-ghost btn-sm" onClick={clearPins}><Trash2 size={14} /> Wis lijst</button></div>}>
        <div className="card p-3 text-sm">
          {(pins.data ?? []).filter((r) => r.pin).length === 0 ? (
            <p className="text-center text-white/50">Geen openstaande pincodes. Reset een pincode om een nieuwe te maken.</p>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1">
              {(pins.data ?? []).filter((r) => r.pin).map((r) => (
                <div key={r.participant_id} className="flex justify-between"><span>{r.name}</span><b className="font-mono tracking-widest text-orange-300">{r.pin}</b></div>
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-white/40">Pincodes worden versleuteld opgeslagen. Deze lijst is alleen zichtbaar voor beheerders. Deelnemers kunnen hun pincode zelf wijzigen via hun profiel (dan verdwijnt hij uit deze lijst).</p>
        </div>
      </Section>

      <Modal open={!!shownPin} onClose={() => setShownPin(null)} title="Nieuwe pincode">
        <p className="text-center text-white/70">Pincode voor <b>{shownPin?.name}</b>:</p>
        <p className="my-4 text-center font-mono text-5xl font-bold tracking-[.3em] text-orange-400">{shownPin?.pin}</p>
        <p className="text-center text-xs text-white/50">Geef deze persoonlijk door (bijv. via een privé-WhatsAppbericht).</p>
      </Modal>

      {edit && <EditParticipant p={edit} isSelf={edit.id === meId} onClose={() => setEdit(null)} />}
    </div>
  )
}

function EditParticipant({ p, isSelf, onClose }: { p: Participant; isSelf: boolean; onClose: () => void }) {
  const [name, setName] = useState(p.name)
  const [nickname, setNickname] = useState(p.nickname ?? '')
  const [isAdmin, setIsAdmin] = useState(p.is_admin)
  const [active, setActive] = useState(p.active)
  const [pin, setPin] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const r = await supabase.from('participants').update({ name: name.trim(), nickname: nickname.trim() || null, is_admin: isAdmin, active }).eq('id', p.id)
    if (r.error) return toast(errMsg(r.error), 'err')
    if (pin) {
      try {
        await rpc('admin_set_pin', { p_participant: p.id, p_pin: pin })
      } catch (err) {
        return toast(errMsg(err), 'err')
      }
    }
    toast('Opgeslagen')
    onClose()
  }
  async function avatar(file?: File) {
    if (!file) return
    try {
      const small = await compressAvatar(file)
      const path = `${p.id}/${Date.now()}.jpg`
      const up = await supabase.storage.from('avatars').upload(path, small, { contentType: 'image/jpeg' })
      if (up.error) throw up.error
      const r = await supabase.from('participants').update({ avatar_path: path }).eq('id', p.id)
      if (r.error) throw r.error
      toast('Profielfoto bijgewerkt')
    } catch (err) {
      toast(errMsg(err), 'err')
    }
  }
  return (
    <Modal open onClose={onClose} title={`${p.name} bewerken`}>
      <form onSubmit={save} className="space-y-4">
        <div className="flex items-center gap-3">
          <Avatar p={p} size={56} />
          <button type="button" className="btn-ghost btn-sm" onClick={() => fileRef.current?.click()}><Camera size={14} /> Profielfoto</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => avatar(e.target.files?.[0])} />
        </div>
        <label className="block"><span className="label">Naam</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required /></label>
        <label className="block"><span className="label">Bijnaam</span><input className="input" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={40} /></label>
        <label className="block"><span className="label">Zelf een pincode instellen (optioneel)</span><input className="input font-mono tracking-widest" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="4–6 cijfers" /></label>
        <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-orange-500" checked={isAdmin} disabled={isSelf} onChange={(e) => setIsAdmin(e.target.checked)} /> Beheerder {isSelf && <span className="text-xs text-white/40">(je kunt jezelf niet degraderen)</span>}</label>
        <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-orange-500" checked={active} disabled={isSelf} onChange={(e) => setActive(e.target.checked)} /> Actief (inactieve deelnemers kunnen niet inloggen en staan niet in klassementen)</label>
        <button className="btn-primary w-full">Opslaan</button>
      </form>
    </Modal>
  )
}
