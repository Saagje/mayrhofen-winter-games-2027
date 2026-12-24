import { useEffect, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import { useApp } from '../lib/app'
import { supabase, errMsg } from '../lib/supabase'
import { Empty, PageHeader, Spinner, toast } from '../components/ui'

export type SurveyRow = { participant_id: string; recommend: number; favorite: string | null; improve: string | null; missing: string | null; pay: string | null; created_at: string; updated_at: string }

/** De enquête staat open op de laatste twee dagen, of als de beheerder hem opent. */
export function surveyOpen(s: { survey_open?: boolean; trip_end: string } | null, today: string) {
  if (!s) return false
  if (s.survey_open) return true
  const d = new Date(s.trip_end + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() - 1)
  return today >= d.toISOString().slice(0, 10)
}

const PAY = ['Niets', '€1–2 per persoon', '€3–5 per persoon', '€5–10 per persoon', 'Meer dan €10 per persoon']

export default function Survey() {
  const { meId, settings, today } = useApp()
  const [row, setRow] = useState<Partial<SurveyRow> | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!meId) return
    supabase.from('survey_responses').select('*').eq('participant_id', meId).maybeSingle().then(({ data }) => {
      setRow(data ?? {})
      if (data) setDone(true)
    })
  }, [meId])

  const open = surveyOpen(settings, today)
  if (!row) return <Spinner />
  const set = (k: keyof SurveyRow, v: unknown) => setRow({ ...row, [k]: v })

  async function save() {
    if (row?.recommend == null) return toast('Geef eerst een cijfer', 'err')
    setBusy(true)
    const body = { participant_id: meId, recommend: row.recommend, favorite: row.favorite?.trim() || null, improve: row.improve?.trim() || null, missing: row.missing?.trim() || null, pay: row.pay || null, updated_at: new Date().toISOString() }
    const r = await supabase.from('survey_responses').upsert(body)
    setBusy(false)
    if (r.error) return toast(errMsg(r.error), 'err')
    setDone(true)
    toast('Dankjewel! 🙏')
  }

  return (
    <div>
      <PageHeader title="Hoe was de app?" subtitle="5 korte vragen" icon={<ClipboardCheck className="text-ice-300" />} />
      {!open ? (
        <Empty icon="📝" text="De enquête gaat open op de laatste dagen van de reis." />
      ) : (
        <div className="space-y-4">
          {done && <div className="card border-emerald-400/30 p-3 text-sm text-emerald-200">✅ Ingevuld, dankjewel! Je kunt je antwoorden nog aanpassen.</div>}
          <div className="card p-4">
            <p className="mb-1 font-semibold">1. Hoe waarschijnlijk is het dat je deze app aanraadt aan een andere groep?</p>
            <p className="mb-3 text-xs text-white/50">0 = zeker niet · 10 = zeker wel</p>
            <div className="grid grid-cols-11 gap-1">
              {Array.from({ length: 11 }, (_, i) => (
                <button key={i} onClick={() => set('recommend', i)} className={`rounded-lg py-2 text-sm font-bold ${row.recommend === i ? 'bg-orange-500 text-white' : 'bg-white/10'}`}>{i}</button>
              ))}
            </div>
          </div>
          <label className="card block p-4">
            <span className="mb-2 block font-semibold">2. Wat vond je het leukst aan de app?</span>
            <textarea className="input min-h-20" value={row.favorite ?? ''} onChange={(e) => set('favorite', e.target.value)} maxLength={1000} />
          </label>
          <label className="card block p-4">
            <span className="mb-2 block font-semibold">3. Wat was irritant of moet beter?</span>
            <textarea className="input min-h-20" value={row.improve ?? ''} onChange={(e) => set('improve', e.target.value)} maxLength={1000} />
          </label>
          <label className="card block p-4">
            <span className="mb-2 block font-semibold">4. Wat heb je gemist?</span>
            <textarea className="input min-h-20" value={row.missing ?? ''} onChange={(e) => set('missing', e.target.value)} maxLength={1000} />
          </label>
          <div className="card p-4">
            <p className="mb-3 font-semibold">5. Wat zou je ervoor betalen voor een hele reis?</p>
            <div className="flex flex-wrap gap-2">
              {PAY.map((p) => (
                <button key={p} onClick={() => set('pay', p)} className={`chip py-2 text-sm ${row.pay === p ? 'bg-orange-500 text-white' : 'bg-white/10'}`}>{p}</button>
              ))}
            </div>
          </div>
          <button className="btn-primary w-full" disabled={busy || row.recommend == null} onClick={save}>{done ? 'Antwoorden bijwerken' : 'Versturen'}</button>
          <p className="px-1 text-center text-xs text-white/40">Alleen de beheerder ziet de antwoorden.</p>
        </div>
      )}
    </div>
  )
}
