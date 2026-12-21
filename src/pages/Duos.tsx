import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Users, Camera, Check, X, Shuffle } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { useSignedUrls } from '../hooks/useSignedUrls'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import { uploadPhoto } from '../lib/uploadPhoto'
import type { DuoPair, Photo } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, toast, useConfirm } from '../components/ui'
import { formatDay } from '../lib/time'

const statusText = { open: 'Nog te doen', ingediend: 'Ingeleverd, wacht op beoordeling', goedgekeurd: 'Gehaald ✅', afgekeurd: 'Afgekeurd ❌' }

export default function Duos() {
  const { meId, me, byId, today, settings } = useApp()
  const [submit, setSubmit] = useState<DuoPair | null>(null)
  const confirm = useConfirm()
  const data = useLive(['duo_pairs'], async () => {
    const pairs = (await q(supabase.from('duo_pairs').select('*').order('day', { ascending: false }).order('created_at'))) as DuoPair[]
    const ids = pairs.map((p) => p.photo_id).filter(Boolean) as string[]
    const photos = ids.length ? ((await q(supabase.from('photos').select('*').in('id', ids))) as Photo[]) : []
    return { pairs, photos: new Map(photos.map((p) => [p.id, p])) }
  })
  const thumbs = useSignedUrls(data.data ? [...data.data.photos.values()].map((p) => p.thumb_path) : [])
  if (!data.data) return <Spinner />
  const { pairs, photos } = data.data
  const days = [...new Set(pairs.map((p) => p.day))]
  const running = !!settings && today >= settings.trip_start && today <= settings.trip_end
  const inPair = (p: DuoPair) => [p.a_id, p.b_id, p.c_id].includes(meId)

  async function make(replace: boolean) {
    if (replace && !(await confirm.ask("De duo's van vandaag opnieuw indelen?"))) return
    try {
      await rpc('admin_make_duos', { p_day: today, p_replace: replace })
      toast("Duo's ingedeeld 👯")
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }
  async function review(p: DuoPair, status: DuoPair['status']) {
    const r = await supabase.from('duo_pairs').update({ status }).eq('id', p.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }

  return (
    <div>
      {confirm.node}
      <PageHeader title="Duo-opdrachten" subtitle="Elke dag een nieuw koppel" icon={<Users className="text-ice-300" />} />
      <p className="mb-3 px-1 text-sm text-white/60">Elke ochtend om 08:00 worden er willekeurige duo's gemaakt (bij een oneven aantal één trio), elk met een eigen opdracht. Lever samen het bewijs in. Gehaald = 2 punten voor allebei.</p>
      {me?.is_admin && (
        <div className="mb-3 flex gap-2">
          {!pairs.some((p) => p.day === today) ? <button className="btn-primary btn-sm flex-1" onClick={() => make(false)}><Shuffle size={16} /> Duo's maken voor vandaag</button> : <button className="btn-ghost btn-sm flex-1" onClick={() => make(true)}><Shuffle size={16} /> Opnieuw indelen</button>}
        </div>
      )}
      {days.length === 0 ? (
        <Empty icon="👯" text={running ? "De duo's van vandaag komen er zo aan." : `De eerste duo's worden gemaakt op ${settings ? formatDay(settings.trip_start) : 'de eerste vakantiedag'}.`} />
      ) : (
        days.map((d) => (
          <div key={d} className="mb-5">
            <h2 className="mb-2 px-1 text-sm font-bold uppercase tracking-wider text-ice-200">{d === today ? 'Vandaag' : formatDay(d)}</h2>
            <div className="grid gap-2">
              {pairs.filter((p) => p.day === d).sort((a, b) => Number(inPair(b)) - Number(inPair(a))).map((p) => {
                const ph = p.photo_id ? photos.get(p.photo_id) : null
                const mine = inPair(p)
                return (
                  <div key={p.id} className={`card p-4 ${mine && d === today ? 'outline outline-2 outline-orange-500' : ''}`}>
                    <div className="mb-2 flex items-center gap-2">
                      {[p.a_id, p.b_id, p.c_id].filter(Boolean).map((id) => <span key={id} className="flex items-center gap-1.5 text-sm font-semibold"><Avatar p={byId.get(id!)} size={28} />{byId.get(id!)?.name}</span>)}
                      {mine && <span className="chip ml-auto bg-orange-500/20 text-orange-300">Jouw duo</span>}
                    </div>
                    <p className="font-bold">{p.task}</p>
                    <div className="mt-2 flex items-center gap-2">
                      {ph && thumbs[ph.thumb_path] && <Link to={`/fotos?foto=${ph.id}`}><img src={thumbs[ph.thumb_path]} alt="" className="h-12 w-12 rounded-xl object-cover" /></Link>}
                      <div className="flex-1">
                        <p className={`text-xs ${p.status === 'goedgekeurd' ? 'text-green-400' : p.status === 'afgekeurd' ? 'text-red-300' : 'text-white/50'}`}>{statusText[p.status]} · {p.points} pt</p>
                        {p.note && <p className="text-xs text-white/60">{p.note}</p>}
                      </div>
                      {mine && p.status !== 'goedgekeurd' && <button className="btn-primary btn-sm" onClick={() => setSubmit(p)}><Camera size={14} /> {p.status === 'open' ? 'Inleveren' : 'Opnieuw'}</button>}
                      {me?.is_admin && p.status !== 'goedgekeurd' && p.status !== 'open' && <button onClick={() => review(p, 'goedgekeurd')} className="rounded-lg bg-green-500/20 p-2 text-green-300" aria-label="Goedkeuren"><Check size={16} /></button>}
                      {me?.is_admin && p.status === 'ingediend' && <button onClick={() => review(p, 'afgekeurd')} className="rounded-lg bg-red-500/15 p-2 text-red-300" aria-label="Afkeuren"><X size={16} /></button>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))
      )}
      {submit && <DuoSubmit p={submit} onClose={() => setSubmit(null)} onSaved={data.reload} />}
    </div>
  )
}

function DuoSubmit({ p, onClose, onSaved }: { p: DuoPair; onClose: () => void; onSaved: () => void }) {
  const { meId, today } = useApp()
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!meId) return
    if (!file && !note.trim()) return toast('Voeg een foto of toelichting toe', 'err')
    setBusy(true)
    try {
      const photoId = file ? await uploadPhoto(file, meId, today, `👯 ${p.task}`) : null
      await rpc('submit_duo', { p_pair: p.id, p_photo: photoId, p_note: note })
      toast('Ingeleverd 👯')
      onSaved()
      onClose()
    } catch (err) {
      toast(errMsg(err), 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title="Duo-opdracht inleveren">
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-white/70">{p.task}</p>
        <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button type="button" className="btn-ghost w-full" onClick={() => ref.current?.click()}><Camera size={16} /> {file ? file.name : 'Kies of maak een foto'}</button>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Toelichting (optioneel)" />
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Bezig…' : 'Inleveren'}</button>
      </form>
    </Modal>
  )
}
