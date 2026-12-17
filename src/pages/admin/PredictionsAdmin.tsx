import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../../lib/supabase'
import type { Prediction, Question } from '../../lib/types'
import { Modal, Section, toast, useConfirm } from '../../components/ui'
import { ParticipantPicker } from '../../components/ParticipantPicker'
import { formatDateTime, isoToViennaInput, viennaInputToIso } from '../../lib/time'

export function PredictionsAdmin() {
  const { participants, byId, settings } = useApp()
  const confirm = useConfirm()
  const data = useLive(['prediction_questions', 'predictions'], async () => {
    const [qs, ps] = await Promise.all([q(supabase.from('prediction_questions').select('*').order('sort')), q(supabase.from('predictions').select('question_id,participant_id'))])
    return { qs: qs as Question[], ps: ps as Pick<Prediction, 'question_id' | 'participant_id'>[] }
  })
  const [edit, setEdit] = useState<{ id?: string; question: string; deadline: string; points: number; sort: number } | null>(null)
  const [grading, setGrading] = useState<Question | null>(null)
  const [correct, setCorrect] = useState<string[]>([])
  const active = participants.filter((p) => p.active).length

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!edit) return
    const row = { question: edit.question.trim(), deadline: viennaInputToIso(edit.deadline), points: edit.points, sort: edit.sort }
    const r = edit.id ? await supabase.from('prediction_questions').update(row).eq('id', edit.id) : await supabase.from('prediction_questions').insert(row)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Vraag opgeslagen')
    setEdit(null)
    data.reload()
  }
  async function setStatus(qq: Question, status: 'open' | 'gesloten') {
    const patch = status === 'gesloten' ? { status, deadline: new Date().toISOString() } : { status, correct_ids: [], graded_at: null }
    if (status === 'open' && new Date(qq.deadline) < new Date()) return toast('Pas eerst de deadline aan naar een moment in de toekomst (Bewerken).', 'err')
    const r = await supabase.from('prediction_questions').update(patch).eq('id', qq.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function grade() {
    if (!grading) return
    try {
      await rpc('admin_grade_question', { p_question: grading.id, p_correct: correct })
      toast(correct.length ? 'Beoordeeld — punten zijn toegekend' : 'Beoordeling verwijderd')
      setGrading(null)
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }
  async function remove(qq: Question) {
    if (!(await confirm.ask(`Vraag “${qq.question}” en alle antwoorden verwijderen?`))) return
    const r = await supabase.from('prediction_questions').delete().eq('id', qq.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }

  const defaultDeadline = settings ? `${settings.trip_start}T08:00` : ''
  return (
    <div>
      {confirm.node}
      <Section title="Voorspellingsvragen" action={<button className="btn-primary btn-sm" onClick={() => setEdit({ question: '', deadline: defaultDeadline, points: 3, sort: (data.data?.qs.length ?? 0) + 1 })}>+ Vraag</button>}>
        <div className="grid gap-3">
          {(data.data?.qs ?? []).map((qq) => {
            const n = data.data!.ps.filter((p) => p.question_id === qq.id).length
            const expired = new Date(qq.deadline) < new Date()
            return (
              <div key={qq.id} className="card p-4">
                <p className="font-bold">{qq.question}</p>
                <p className="mb-3 text-xs text-white/50">
                  {qq.status === 'open' && !expired ? 'Open' : qq.status === 'beoordeeld' ? 'Beoordeeld' : 'Gesloten'} · deadline {formatDateTime(qq.deadline)} · {qq.points} pt · {n}/{active} ingevuld
                </p>
                {qq.status === 'beoordeeld' && <p className="mb-3 text-sm">✅ Juist: <b className="text-gold">{qq.correct_ids.map((id) => byId.get(id)?.name).join(', ')}</b></p>}
                <div className="flex flex-wrap gap-2">
                  <button className="btn-ghost btn-sm" onClick={() => setEdit({ id: qq.id, question: qq.question, deadline: isoToViennaInput(qq.deadline), points: qq.points, sort: qq.sort })}>Bewerken</button>
                  {qq.status === 'open' && <button className="btn-ghost btn-sm" onClick={() => setStatus(qq, 'gesloten')}>Nu sluiten</button>}
                  {qq.status !== 'open' && <button className="btn-ghost btn-sm" onClick={() => setStatus(qq, 'open')}>Heropenen</button>}
                  <button className="btn-primary btn-sm" onClick={() => { setGrading(qq); setCorrect(qq.correct_ids) }}>Beoordelen</button>
                  <button className="btn-ghost btn-sm ml-auto text-red-300" onClick={() => remove(qq)} aria-label="Verwijderen"><Trash2 size={14} /></button>
                </div>
              </div>
            )
          })}
        </div>
        <p className="mt-2 px-1 text-xs text-white/40">Na de deadline kunnen deelnemers niets meer wijzigen (dit wordt door de database afgedwongen). Beoordelen sluit de vraag automatisch. Meerdere juiste antwoorden zijn mogelijk bij een gedeelde winnaar.</p>
      </Section>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Vraag bewerken' : 'Nieuwe vraag'}>
        {edit && (
          <form onSubmit={save} className="space-y-4">
            <label className="block"><span className="label">Vraag</span><input className="input" value={edit.question} onChange={(e) => setEdit({ ...edit, question: e.target.value })} required minLength={3} maxLength={200} placeholder="Wie …?" /></label>
            <label className="block"><span className="label">Deadline (Oostenrijkse tijd)</span><input className="input" type="datetime-local" value={edit.deadline} onChange={(e) => setEdit({ ...edit, deadline: e.target.value })} required /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="label">Punten</span><input className="input" type="number" min={0} max={20} value={edit.points} onChange={(e) => setEdit({ ...edit, points: Number(e.target.value) })} /></label>
              <label className="block"><span className="label">Volgorde</span><input className="input" type="number" value={edit.sort} onChange={(e) => setEdit({ ...edit, sort: Number(e.target.value) })} /></label>
            </div>
            <button className="btn-primary w-full">Opslaan</button>
          </form>
        )}
      </Modal>

      <Modal open={!!grading} onClose={() => setGrading(null)} title={`Beoordelen: ${grading?.question ?? ''}`}>
        <p className="mb-3 text-sm text-white/60">Kies het juiste antwoord (of meerdere bij een gedeelde winnaar). Niemand kiezen = beoordeling ongedaan maken.</p>
        <ParticipantPicker multi participants={participants} selected={correct} onToggle={(id) => setCorrect(correct.includes(id) ? correct.filter((x) => x !== id) : [...correct, id])} />
        <button className="btn-primary mt-4 w-full" onClick={grade}>{correct.length ? 'Beoordeling opslaan' : 'Beoordeling verwijderen'}</button>
      </Modal>
    </div>
  )
}
