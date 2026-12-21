import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Target, Check, X, Camera, Trash2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { useSignedUrls } from '../hooks/useSignedUrls'
import { supabase, q, errMsg } from '../lib/supabase'
import { uploadPhoto } from '../lib/uploadPhoto'
import type { Challenge, ChallengeSub, Photo } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, toast, useConfirm } from '../components/ui'
import { formatDay } from '../lib/time'

const statusLabel = { ingediend: 'Wacht op beoordeling', goedgekeurd: 'Gehaald ✅', afgekeurd: 'Afgekeurd ❌' }

export default function Challenges() {
  const { meId, me, byId, today, settings } = useApp()
  const [submit, setSubmit] = useState<Challenge | null>(null)
  const confirm = useConfirm()
  const data = useLive(['daily_challenges', 'challenge_submissions'], async () => {
    const [ch, subs] = await Promise.all([
      q(supabase.from('daily_challenges').select('*').order('day', { ascending: false }).order('created_at')),
      q(supabase.from('challenge_submissions').select('*').order('created_at')),
    ])
    const ids = (subs as ChallengeSub[]).map((s) => s.photo_id).filter(Boolean) as string[]
    const photos = ids.length ? ((await q(supabase.from('photos').select('*').in('id', ids))) as Photo[]) : []
    return { ch: ch as Challenge[], subs: subs as ChallengeSub[], photos: new Map(photos.map((p) => [p.id, p])) }
  })
  const thumbs = useSignedUrls(data.data ? [...data.data.photos.values()].map((p) => p.thumb_path) : [])
  if (!data.data) return <Spinner />
  const { ch, subs, photos } = data.data
  const visible = [...ch.filter((c) => c.day <= today), ...(me?.is_admin ? ch.filter((c) => c.day > today).reverse() : [])]

  async function review(s: ChallengeSub, status: ChallengeSub['status']) {
    const r = await supabase.from('challenge_submissions').update({ status, reviewed_at: new Date().toISOString() }).eq('id', s.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function remove(s: ChallengeSub) {
    if (!(await confirm.ask('Inzending verwijderen?'))) return
    const r = await supabase.from('challenge_submissions').delete().eq('id', s.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }

  return (
    <div>
      {confirm.node}
      <PageHeader title="Dagopdrachten" subtitle="Elke dag een nieuwe challenge" icon={<Target className="text-ice-300" />} />
      {visible.length === 0 ? (
        <Empty icon="🎯" text={`De eerste opdracht verschijnt op ${settings ? formatDay(settings.trip_start) : 'de eerste vakantiedag'}. Elke ochtend komt er een nieuwe bij.`} />
      ) : (
        <div className="grid gap-3">
          {visible.map((c) => {
            const list = subs.filter((s) => s.challenge_id === c.id)
            const mine = list.find((s) => s.participant_id === meId)
            const isToday = c.day === today
            const future = c.day > today
            return (
              <div key={c.id} className={`card p-4 ${isToday ? 'outline outline-2 outline-orange-500' : ''} ${future ? 'opacity-60' : ''}`}>
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-ice-300">{isToday ? 'Vandaag' : formatDay(c.day)}{future && ' · nog geheim voor de rest'}</p>
                    <p className="h-display text-xl">{c.title}</p>
                    {c.description && <p className="mt-1 text-sm text-white/70">{c.description}</p>}
                  </div>
                  <span className="chip bg-orange-500/20 text-orange-300">{c.points} pt</span>
                </div>
                {!future && (
                  <div className="mt-3">
                    {mine ? (
                      <p className="text-sm">Jouw inzending: <b>{statusLabel[mine.status]}</b></p>
                    ) : (
                      <button className="btn-primary btn-sm" onClick={() => setSubmit(c)}><Camera size={16} /> Inleveren</button>
                    )}
                  </div>
                )}
                {list.length > 0 && (
                  <div className="mt-3 grid gap-2">
                    {list.map((s) => {
                      const ph = s.photo_id ? photos.get(s.photo_id) : null
                      return (
                        <div key={s.id} className="flex items-center gap-2 rounded-2xl bg-white/5 p-2">
                          {ph && thumbs[ph.thumb_path] ? (
                            <Link to={`/fotos?foto=${ph.id}`}><img src={thumbs[ph.thumb_path]} alt="" className="h-12 w-12 rounded-xl object-cover" /></Link>
                          ) : (
                            <Avatar p={byId.get(s.participant_id)} size={48} />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold">{byId.get(s.participant_id)?.name}</p>
                            {s.note && <p className="truncate text-xs text-white/60">{s.note}</p>}
                            <p className={`text-xs ${s.status === 'goedgekeurd' ? 'text-green-400' : s.status === 'afgekeurd' ? 'text-red-300' : 'text-white/50'}`}>{statusLabel[s.status]}</p>
                          </div>
                          {me?.is_admin && s.status !== 'goedgekeurd' && <button onClick={() => review(s, 'goedgekeurd')} className="rounded-lg bg-green-500/20 p-2 text-green-300" aria-label="Goedkeuren"><Check size={16} /></button>}
                          {me?.is_admin && s.status !== 'afgekeurd' && <button onClick={() => review(s, 'afgekeurd')} className="rounded-lg bg-red-500/15 p-2 text-red-300" aria-label="Afkeuren"><X size={16} /></button>}
                          {(me?.is_admin || (s.participant_id === meId && s.status !== 'goedgekeurd')) && <button onClick={() => remove(s)} className="rounded-lg bg-white/10 p-2 text-white/60" aria-label="Verwijderen"><Trash2 size={16} /></button>}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <p className="mt-4 px-1 text-xs text-white/50">De beheerder keurt inzendingen goed. Goedgekeurde opdrachten leveren punten op voor het klassement. Je bewijsfoto komt ook in het album.</p>
      {submit && <SubmitForm c={submit} onClose={() => setSubmit(null)} onSaved={data.reload} />}
    </div>
  )
}

function SubmitForm({ c, onClose, onSaved }: { c: Challenge; onClose: () => void; onSaved: () => void }) {
  const { meId, today } = useApp()
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!meId) return
    if (!file && !note.trim()) return toast('Voeg een foto of een toelichting toe', 'err')
    setBusy(true)
    try {
      const photoId = file ? await uploadPhoto(file, meId, today, `🎯 ${c.title}`) : null
      const r = await supabase.from('challenge_submissions').insert({ challenge_id: c.id, participant_id: meId, photo_id: photoId, note: note.trim() || null })
      if (r.error) throw r.error
      toast('Ingeleverd 🎯')
      onSaved()
      onClose()
    } catch (err) {
      toast(errMsg(err), 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title={c.title}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <span className="label">Bewijsfoto</span>
          <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button type="button" className="btn-ghost w-full" onClick={() => ref.current?.click()}><Camera size={16} /> {file ? file.name : 'Kies of maak een foto'}</button>
        </div>
        <label className="block"><span className="label">Toelichting (optioneel)</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Bv. gelukt bij de Penkenbahn" /></label>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Bezig…' : 'Inleveren'}</button>
      </form>
    </Modal>
  )
}
