import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useApp } from '../lib/app'
import { supabase } from '../lib/supabase'
import { useSchedule, viennaTime } from '../pages/Schedule'
import { usePacking } from '../pages/Packing'
import { surveyOpen } from '../pages/Survey'

/** Kaartjes op het beginscherm: programma van vandaag, paklijst vóór vertrek en de enquête. */
export function HomeExtras() {
  const { meId, settings, today } = useApp()
  const sched = useSchedule()
  const before = !!settings && today < settings.trip_start
  const pack = usePacking(before ? meId : null)
  const survey = surveyOpen(settings, today)
  const [surveyDone, setSurveyDone] = useState(true)
  useEffect(() => {
    if (!survey || !meId) return
    supabase.from('survey_responses').select('participant_id').eq('participant_id', meId).maybeSingle().then(({ data }) => setSurveyDone(!!data))
  }, [survey, meId])

  const now = viennaTime()
  const todayItems = (sched.data ?? []).filter((x) => x.day === today && x.at.slice(0, 5) >= now).slice(0, 3)
  const packDone = pack.data ? pack.data.items.filter((i) => pack.data!.checked.has(i.id)).length : 0
  const packTotal = pack.data?.items.length ?? 0

  return (
    <>
      {survey && !surveyDone && (
        <Link to="/enquete" className="mb-3 flex items-center gap-3 rounded-3xl bg-gradient-to-r from-ice-500 to-navy-600 p-4 shadow-lg">
          <span className="text-3xl">📝</span>
          <div className="flex-1"><p className="font-bold">Hoe was de app?</p><p className="text-sm text-white/80">5 korte vragen, duurt 1 minuut</p></div>
          <ChevronRight />
        </Link>
      )}
      {todayItems.length > 0 && (
        <Link to="/programma" className="card mb-3 block p-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ice-300">Vandaag op het programma</p>
          {todayItems.map((x) => (
            <div key={x.id} className="flex items-center gap-3 py-1">
              <span className="w-11 font-mono text-sm font-bold text-orange-400">{x.at.slice(0, 5)}</span>
              <span>{x.emoji}</span>
              <span className="flex-1 truncate font-semibold">{x.title}</span>
            </div>
          ))}
        </Link>
      )}
      {before && packTotal > 0 && packDone < packTotal && (
        <Link to="/paklijst" className="card mb-3 flex items-center gap-3 p-4">
          <span className="text-3xl">🎒</span>
          <div className="flex-1">
            <p className="font-bold">Paklijst · {packDone}/{packTotal}</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-ice-400" style={{ width: `${(packDone / packTotal) * 100}%` }} /></div>
          </div>
          <ChevronRight className="text-white/40" />
        </Link>
      )}
    </>
  )
}
