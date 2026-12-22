import { useRef, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { Camera, LogOut, KeyRound, Pencil, ShieldCheck } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg, avatarUrl } from '../lib/supabase'
import { computeStandings } from '../lib/standings'
import { compressAvatar } from '../lib/images'
import type { Award, Photo, Prediction, Question, RoundResult, SkiStat, VoteCategory } from '../lib/types'
import { Avatar, Modal, Section, Spinner, medalFor, toast } from '../components/ui'
import { formatDay, minutesToText } from '../lib/time'
import { num } from '../lib/format'

const sourceLabel: Record<string, string> = { stemmen: 'Stemrondes', voorspellingen: 'Voorspellingen', ski: 'Ski', bonus: 'Bonus', award: 'Awards', bingo: 'Bingo', opdrachten: 'Opdrachten', duels: 'Duels', duos: "Duo's", ochtend: 'Ochtendvragen' }

export default function Profile() {
  const { id: paramId } = useParams()
  const { meId, byId, participants, ledger, today, logout, settings } = useApp()
  const id = paramId ?? meId!
  const p = byId.get(id)
  const isMe = id === meId
  const [editOpen, setEditOpen] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [zoom, setZoom] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const data = useLive(['ski_stats', 'round_results', 'awards', 'predictions', 'photos'], async () => {
    const [ski, results, awards, preds, qs, photos, cats] = await Promise.all([
      q(supabase.from('ski_stats').select('*').eq('participant_id', id).order('day')),
      q(supabase.from('round_results').select('*').eq('participant_id', id)),
      q(supabase.from('awards').select('*').eq('participant_id', id)),
      q(supabase.from('predictions').select('*').eq('participant_id', id)),
      q(supabase.from('prediction_questions').select('*').order('sort')),
      q(supabase.from('photos').select('id').eq('participant_id', id)),
      q(supabase.from('vote_categories').select('*')),
    ])
    return { ski: ski as SkiStat[], results: results as RoundResult[], awards: awards as Award[], preds: preds as Prediction[], qs: qs as Question[], photos: (photos as Pick<Photo, 'id'>[]).length, cats: new Map((cats as VoteCategory[]).map((c) => [c.id, c])) }
  }, [id])

  if (!p) return <Spinner label="Deelnemer laden…" />
  const standing = computeStandings(participants, ledger, { today, base: settings?.start_points ?? 0 }).find((s) => s.participant.id === id)
  const mine = ledger.filter((r) => r.participant_id === id)
  const bySource = Object.entries(mine.reduce<Record<string, number>>((a, r) => ({ ...a, [r.source]: (a[r.source] ?? 0) + r.points }), {}))
  const d = data.data
  const ski = d?.ski ?? []
  const tot = ski.reduce((a, s) => ({ km: a.km + Number(s.km), v: a.v + s.vertical_m, r: a.r + s.runs, l: a.l + s.lifts, m: a.m + s.ski_minutes, max: Math.max(a.max, Number(s.max_speed ?? 0)) }), { km: 0, v: 0, r: 0, l: 0, m: 0, max: 0 })

  async function uploadAvatar(file?: File) {
    if (!file) return
    try {
      const small = await compressAvatar(file)
      const path = `${id}/${Date.now()}.jpg`
      const up = await supabase.storage.from('avatars').upload(path, small, { contentType: 'image/jpeg', upsert: true })
      if (up.error) throw up.error
      const old = p?.avatar_path
      const r = await supabase.from('participants').update({ avatar_path: path }).eq('id', id)
      if (r.error) throw r.error
      if (old) supabase.storage.from('avatars').remove([old])
      toast('Profielfoto bijgewerkt')
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  return (
    <div className="safe-top mt-2">
      <div className="card relative mb-5 overflow-hidden p-5 text-center">
        <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-r from-ice-500/40 to-navy-600/40" />
        <div className="relative mx-auto w-fit">
          <button onClick={() => p.avatar_path && setZoom(true)} className="block rounded-full active:scale-95" aria-label="Foto groter bekijken">
            <Avatar p={p} size={104} ring={standing && standing.rank <= 3 ? (['gold', 'silver', 'bronze'] as const)[standing.rank - 1] : 'ice'} />
          </button>
          {isMe && (
            <button onClick={() => fileRef.current?.click()} className="absolute bottom-0 right-0 rounded-full bg-orange-500 p-2 shadow-lg" aria-label="Profielfoto wijzigen"><Camera size={16} /></button>
          )}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => uploadAvatar(e.target.files?.[0])} />
        </div>
        {zoom && p.avatar_path && (
          <div className="fixed inset-0 z-[100] grid place-items-center bg-black/90 p-6" onClick={() => setZoom(false)} role="dialog" aria-label={`Foto van ${p.name}`}>
            <img src={avatarUrl(p.avatar_path) ?? undefined} alt={p.name} className="animate-pop max-h-[80vh] w-full max-w-md rounded-3xl object-contain shadow-2xl" />
            <p className="absolute bottom-[calc(env(safe-area-inset-bottom)+2rem)] left-0 right-0 text-center text-sm text-white/60">{p.name} · tik om te sluiten</p>
          </div>
        )}
        <h1 className="h-display mt-3 text-3xl">{p.name}</h1>
        {p.nickname && <p className="text-ice-300">“{p.nickname}”</p>}
        {p.is_admin && <p className="mt-1 inline-flex items-center gap-1 text-xs text-orange-400"><ShieldCheck size={14} /> Beheerder</p>}
        {p.bio && <p className="mx-auto mt-2 max-w-sm text-sm text-white/70">{p.bio}</p>}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-white/5 p-2"><p className="h-display text-2xl">{standing ? medalFor(standing.rank) ?? `#${standing.rank}` : '–'}</p><p className="text-[11px] text-ice-300">positie</p></div>
          <div className="rounded-2xl bg-white/5 p-2"><p className="h-display text-2xl text-orange-400">{standing?.points ?? 0}</p><p className="text-[11px] text-ice-300">punten</p></div>
          <div className="rounded-2xl bg-white/5 p-2"><p className="h-display text-2xl">{d?.photos ?? '–'}</p><p className="text-[11px] text-ice-300">foto's</p></div>
        </div>
        {isMe && (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button className="btn-ghost btn-sm" onClick={() => setEditOpen(true)}><Pencil size={14} /> Profiel</button>
            <button className="btn-ghost btn-sm" onClick={() => setPinOpen(true)}><KeyRound size={14} /> Pincode</button>
            <button className="btn-ghost btn-sm" onClick={logout}><LogOut size={14} /> Uitloggen</button>
          </div>
        )}
      </div>

      <Section title="Punten">
        <div className="card p-4">
          {bySource.length === 0 && !settings?.start_points ? <p className="text-center text-sm text-white/50">Nog geen punten.</p> : (
            <div className="flex flex-wrap gap-2">
              {!!settings?.start_points && <span className="chip bg-ice-400/15 text-sm">Startpunten: <b className="text-ice-200">{settings.start_points}</b></span>}
              {bySource.map(([s, n]) => <span key={s} className="chip bg-white/10 text-sm">{sourceLabel[s]}: <b className="text-orange-400">{n}</b></span>)}
            </div>
          )}
          {mine.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-ice-300">Alle puntenregels ({mine.length})</summary>
              <ul className="mt-2 space-y-1">
                {[...mine].sort((a, b) => b.day.localeCompare(a.day)).map((r, i) => (
                  <li key={i} className="flex justify-between gap-2 text-white/70"><span className="truncate">{formatDay(r.day)} · {r.label}</span><b className={r.points < 0 ? 'text-red-400' : 'text-white'}>{r.points > 0 ? '+' : ''}{r.points}</b></li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </Section>

      <Section title="Awards & medailles">
        <div className="card p-4">
          {!d ? <Spinner /> : d.results.length + d.awards.length === 0 ? <p className="text-center text-sm text-white/50">Nog geen awards.</p> : (
            <div className="flex flex-wrap gap-2">
              {d.awards.map((a) => <span key={a.id} className="chip bg-gold/20 text-gold">{a.emoji} {a.title}</span>)}
              {d.results.sort((a, b) => a.place - b.place).map((r) => {
                const c = d.cats.get(r.category_id)
                return <span key={r.round_id + r.category_id} className={`chip ${r.place === 1 ? 'bg-gold/20 text-gold' : r.place === 2 ? 'bg-silver/20 text-silver' : 'bg-bronze/20 text-bronze'}`}>{medalFor(r.place)} {c?.emoji} {c?.name}</span>
              })}
            </div>
          )}
        </div>
      </Section>

      <Section title="Skistatistieken">
        <div className="card p-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            {[['km', num(tot.km, 1)], ['hoogtemeters', num(tot.v)], ['afdalingen', num(tot.r)], ['liftritten', num(tot.l)], ['skitijd', minutesToText(tot.m)], ['max km/u', tot.max ? num(tot.max, 1) : '–']].map(([l, v]) => (
              <div key={l}><p className="h-display text-xl">{v}</p><p className="text-[11px] text-ice-300">{l}</p></div>
            ))}
          </div>
          {ski.length > 0 && (
            <ul className="mt-4 space-y-1 border-t border-white/10 pt-3 text-sm text-white/70">
              {ski.map((s) => <li key={s.id} className="flex justify-between"><span>{formatDay(s.day)}</span><span>{num(Number(s.km), 1)} km · {num(s.vertical_m)} m · {s.runs} afd.</span></li>)}
            </ul>
          )}
        </div>
      </Section>

      <Section title="Voorspellingen">
        <div className="card divide-y divide-white/5">
          {!d ? <Spinner /> : d.qs.map((qq) => {
            const pr = d.preds.find((x) => x.question_id === qq.id)
            const correct = qq.status === 'beoordeeld' && pr && qq.correct_ids.includes(pr.answer_id)
            return (
              <div key={qq.id} className="flex items-center gap-2 px-4 py-2.5 text-sm">
                <span className="flex-1 text-white/70">{qq.question}</span>
                <span className="font-semibold">{pr ? byId.get(pr.answer_id)?.name : isMe ? <Link to="/voorspellingen" className="text-orange-400">Invullen</Link> : <span className="text-white/30">verborgen</span>}</span>
                {qq.status === 'beoordeeld' && pr && <span>{correct ? '✅' : '❌'}</span>}
              </div>
            )
          })}
        </div>
      </Section>

      {isMe && <EditProfile open={editOpen} onClose={() => setEditOpen(false)} />}
      {isMe && <ChangePin open={pinOpen} onClose={() => setPinOpen(false)} />}
    </div>
  )
}

function EditProfile({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { me } = useApp()
  const [nickname, setNickname] = useState(me?.nickname ?? '')
  const [bio, setBio] = useState(me?.bio ?? '')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const r = await supabase.from('participants').update({ nickname: nickname.trim() || null, bio: bio.trim() || null }).eq('id', me!.id)
    if (r.error) toast(errMsg(r.error), 'err')
    else {
      toast('Profiel opgeslagen')
      onClose()
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Profiel bewerken">
      <form onSubmit={save} className="space-y-4">
        <label className="block"><span className="label">Bijnaam</span><input className="input" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={40} placeholder="Bv. De Pistenbeul" /></label>
        <label className="block"><span className="label">Over mij</span><textarea className="input min-h-24" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} placeholder="Skiër of snowboarder? Favoriete piste?" /></label>
        <p className="text-xs text-white/50">Je naam kan alleen door de beheerder worden aangepast.</p>
        <button className="btn-primary w-full">Opslaan</button>
      </form>
    </Modal>
  )
}

function ChangePin({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [oldPin, setOld] = useState('')
  const [newPin, setNew] = useState('')
  const [again, setAgain] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (newPin !== again) return toast('De nieuwe pincodes zijn niet gelijk', 'err')
    try {
      await rpc('change_my_pin', { p_old: oldPin, p_new: newPin })
      toast('Pincode gewijzigd 🔐')
      setOld(''); setNew(''); setAgain('')
      onClose()
    } catch (err) {
      toast(errMsg(err), 'err')
    }
  }
  const pinInput = (v: string, set: (s: string) => void, label: string) => (
    <label className="block"><span className="label">{label}</span><input className="input tracking-[.5em]" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={v} onChange={(e) => set(e.target.value.replace(/\D/g, ''))} /></label>
  )
  return (
    <Modal open={open} onClose={onClose} title="Pincode wijzigen">
      <form onSubmit={save} className="space-y-4">
        {pinInput(oldPin, setOld, 'Huidige pincode')}
        {pinInput(newPin, setNew, 'Nieuwe pincode (4–6 cijfers)')}
        {pinInput(again, setAgain, 'Herhaal nieuwe pincode')}
        <button className="btn-primary w-full" disabled={newPin.length < 4}>Wijzigen</button>
      </form>
    </Modal>
  )
}
