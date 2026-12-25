import { useEffect, useState } from 'react'
import { sendOrQueue } from '../lib/offline'
import { supabase, errMsg } from '../lib/supabase'
import type { SkiStat } from '../lib/types'
import { formatDay } from '../lib/time'
import { toast, useConfirm } from './ui'
import { analyzeGpx, parseGpx } from '../lib/gpx'

type Form = { km: string; runs: string; vertical_m: string; lifts: string; hours: string; minutes: string; routes: string; max_speed: string; source: string }
const empty: Form = { km: '', runs: '', vertical_m: '', lifts: '', hours: '', minutes: '', routes: '', max_speed: '', source: 'handmatig' }

function fromStat(s?: SkiStat): Form {
  if (!s) return empty
  return {
    km: String(s.km).replace('.', ','),
    runs: String(s.runs),
    vertical_m: String(s.vertical_m),
    lifts: String(s.lifts),
    hours: String(Math.floor(s.ski_minutes / 60)),
    minutes: String(s.ski_minutes % 60),
    routes: s.routes ?? '',
    max_speed: s.max_speed == null ? '' : String(s.max_speed).replace('.', ','),
    source: s.source,
  }
}

const n = (v: string) => (v.trim() === '' ? 0 : Number(v.replace(',', '.')))

export function SkiForm({ participantId, day, existing, days, onDayChange, onSaved }: { participantId: string; day: string; existing?: SkiStat; days: string[]; onDayChange: (d: string) => void; onSaved?: () => void }) {
  const [f, setF] = useState<Form>(fromStat(existing))
  const [busy, setBusy] = useState(false)
  const confirm = useConfirm()
  useEffect(() => setF(fromStat(existing)), [existing, day, participantId])

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const row = {
      participant_id: participantId,
      day,
      km: n(f.km),
      runs: Math.round(n(f.runs)),
      vertical_m: Math.round(n(f.vertical_m)),
      lifts: Math.round(n(f.lifts)),
      ski_minutes: Math.round(n(f.hours) * 60 + n(f.minutes)),
      routes: f.routes.trim() || null,
      max_speed: f.max_speed.trim() === '' ? null : n(f.max_speed),
      source: f.source,
    }
    if (Object.values(row).some((v) => typeof v === 'number' && Number.isNaN(v))) return toast('Controleer de getallen', 'err')
    setBusy(true)
    try {
      const res = await sendOrQueue({ type: 'upsert', table: 'ski_stats', row, onConflict: 'participant_id,day' })
      toast(res === 'queued' ? 'Bewaard ⛷️ Wordt verstuurd zodra je bereik hebt' : 'Skidag opgeslagen ⛷️')
      onSaved?.()
    } catch (error) {
      toast(errMsg(error).includes('check') ? 'Een van de waarden is onrealistisch hoog, controleer je invoer.' : errMsg(error), 'err')
    } finally {
      setBusy(false)
    }
  }

  async function importGpx(file?: File | null) {
    if (!file) return
    try {
      const s = analyzeGpx(parseGpx(await file.text()))
      if (s.day && s.day !== day) {
        if (days.includes(s.day)) onDayChange(s.day)
        else toast(`Let op: deze track is van ${formatDay(s.day)}, dat is geen vakantiedag.`, 'err')
      }
      setF({
        ...f,
        km: String(s.km).replace('.', ','),
        runs: String(s.runs),
        vertical_m: String(s.vertical),
        lifts: String(s.lifts),
        hours: String(Math.floor(s.minutes / 60)),
        minutes: String(s.minutes % 60),
        max_speed: s.maxSpeed == null ? '' : String(s.maxSpeed).replace('.', ','),
        source: 'gpx',
      })
      toast(`Track ingelezen: ${String(s.km).replace('.', ',')} km, ${s.runs} afdalingen. Controleer en sla op.`)
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  async function remove() {
    if (!existing || !(await confirm.ask(`Skidag ${formatDay(day)} verwijderen?`))) return
    const { error } = await supabase.from('ski_stats').delete().eq('id', existing.id)
    if (error) toast(errMsg(error), 'err')
    else {
      toast('Verwijderd')
      onSaved?.()
    }
  }

  const field = (k: keyof Form, label: string, unit: string, mode: 'numeric' | 'decimal' = 'numeric') => (
    <label className="block">
      <span className="label">{label}</span>
      <div className="relative">
        <input className="input pr-12" inputMode={mode} value={f[k]} onChange={set(k)} placeholder="0" />
        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-white/40">{unit}</span>
      </div>
    </label>
  )

  return (
    <form onSubmit={save} className="card space-y-4 p-4">
      {confirm.node}
      <label className="block">
        <span className="label">Dag</span>
        <select className="input" value={day} onChange={(e) => onDayChange(e.target.value)}>
          {days.map((d, i) => (
            <option key={d} value={d}>Dag {i + 1} — {formatDay(d)}</option>
          ))}
        </select>
      </label>
      <label className="btn-ghost w-full cursor-pointer">
        📥 GPX-bestand importeren (Slopes, Ski Tracks, Strava, Garmin)
        <input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden onChange={(e) => { importGpx(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        {field('km', 'Kilometers', 'km', 'decimal')}
        {field('runs', 'Afdalingen', 'x')}
        {field('vertical_m', 'Hoogtemeters', 'm')}
        {field('lifts', 'Liftritten', 'x')}
      </div>
      <div>
        <span className="label">Totale skitijd</span>
        <div className="grid grid-cols-2 gap-3">
          <div className="relative"><input className="input pr-12" inputMode="numeric" value={f.hours} onChange={set('hours')} placeholder="0" /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-white/40">uur</span></div>
          <div className="relative"><input className="input pr-12" inputMode="numeric" value={f.minutes} onChange={set('minutes')} placeholder="0" /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-white/40">min</span></div>
        </div>
      </div>
      <label className="block">
        <span className="label">Geskiede routes / pistes</span>
        <textarea className="input min-h-20" value={f.routes} onChange={set('routes')} placeholder="Bv. Harakiri, Penken 4, Ahorn familieafdaling…" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        {field('max_speed', 'Max. snelheid (optioneel)', 'km/u', 'decimal')}
        <label className="block">
          <span className="label">Bron</span>
          <select className="input" value={f.source} onChange={set('source')}>
            <option value="handmatig">Handmatig</option>
            <option value="slopes">Slopes-app</option>
            <option value="skiline">Skiline</option>
            <option value="gpx">GPX-import</option>
            <option value="overig">Andere app</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-white/50">Tip: exporteer je skidag als GPX (Slopes: dag openen → delen → GPX; Strava: activiteit → ⋯ → GPX exporteren) en importeer hem hierboven. Of neem de getallen over uit het dagoverzicht. Maximale snelheid is alleen ter informatie en levert géén punten op — ski veilig! 🦺</p>
      <div className="flex gap-2">
        <button className="btn-primary flex-1" disabled={busy}>{busy ? 'Opslaan…' : existing ? 'Bijwerken' : 'Opslaan'}</button>
        {existing && <button type="button" onClick={remove} className="btn-ghost">Verwijderen</button>}
      </div>
    </form>
  )
}
