import { useState } from 'react'
import { CircleHelp, Lock, Check, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive, useNow } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import type { Prediction, Question } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, toast } from '../components/ui'
import { ParticipantPicker } from '../components/ParticipantPicker'
import { formatDateTime } from '../lib/time'

export default function Predictions() {
  const { meId, participants, byId } = useApp()
  const now = useNow(30_000)
  const data = useLive(['prediction_questions', 'predictions'], async () => {
    const [qs, ps] = await Promise.all([q(supabase.from('prediction_questions').select('*').order('sort')), q(supabase.from('predictions').select('*'))])
    return { questions: qs as Question[], predictions: ps as Prediction[] }
  })
  const [editing, setEditing] = useState<Question | null>(null)
  const [choice, setChoice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!data.data) return <Spinner />
  const { questions, predictions } = data.data
  const isOpen = (qq: Question) => qq.status === 'open' && new Date(qq.deadline).getTime() > now
  const mine = new Map(predictions.filter((p) => p.participant_id === meId).map((p) => [p.question_id, p]))
  const answered = questions.filter((qq) => mine.has(qq.id)).length
  const nextDeadline = questions.filter(isOpen).map((qq) => qq.deadline).sort()[0]

  async function save() {
    if (!editing || !choice) return
    setBusy(true)
    const existing = mine.get(editing.id)
    const res = existing
      ? await supabase.from('predictions').update({ answer_id: choice, updated_at: new Date().toISOString() }).eq('id', existing.id)
      : await supabase.from('predictions').insert({ question_id: editing.id, participant_id: meId, answer_id: choice })
    setBusy(false)
    if (res.error) toast(res.error.message.includes('row-level') ? 'De deadline voor deze vraag is verstreken.' : errMsg(res.error), 'err')
    else {
      toast('Voorspelling opgeslagen 🔮')
      setEditing(null)
      data.reload()
    }
  }

  return (
    <div>
      <PageHeader title="Voorspellingen" subtitle="3 punten per juist antwoord" icon={<CircleHelp className="text-ice-300" />} />
      <div className="card mb-4 flex items-center justify-between p-4">
        <div>
          <p className="text-sm text-white/60">Ingevuld</p>
          <p className="h-display text-2xl">{answered}/{questions.length}</p>
        </div>
        {nextDeadline && (
          <div className="text-right">
            <p className="text-sm text-white/60">Deadline</p>
            <p className="font-semibold text-orange-400">{formatDateTime(nextDeadline)}</p>
          </div>
        )}
      </div>
      {questions.length === 0 && <Empty icon="🔮" text="Nog geen voorspellingsvragen." />}
      <div className="grid gap-3">
        {questions.map((qq) => {
          const my = mine.get(qq.id)
          const open = isOpen(qq)
          const others = predictions.filter((p) => p.question_id === qq.id)
          const tally = new Map<string, number>()
          others.forEach((p) => tally.set(p.answer_id, (tally.get(p.answer_id) ?? 0) + 1))
          const top = [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
          const correct = qq.status === 'beoordeeld' && my && qq.correct_ids.includes(my.answer_id)
          return (
            <div key={qq.id} className="card p-4">
              <div className="mb-3 flex items-start justify-between gap-2">
                <p className="font-bold">{qq.question}</p>
                {open ? (
                  <span className="chip shrink-0 bg-emerald-500/20 text-emerald-300">Open</span>
                ) : qq.status === 'beoordeeld' ? (
                  <span className="chip shrink-0 bg-gold/20 text-gold">Beoordeeld</span>
                ) : (
                  <span className="chip shrink-0 bg-white/10 text-white/60"><Lock size={12} /> Gesloten</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {my ? (
                  <>
                    <Avatar p={byId.get(my.answer_id)} size={36} />
                    <span className="flex-1 font-semibold">{byId.get(my.answer_id)?.name}</span>
                  </>
                ) : (
                  <span className="flex-1 text-sm text-white/50">{open ? 'Nog niet ingevuld' : 'Niet ingevuld'}</span>
                )}
                {open && (
                  <button className={my ? 'btn-ghost btn-sm' : 'btn-primary btn-sm'} onClick={() => { setEditing(qq); setChoice(my?.answer_id ?? null) }}>
                    {my ? 'Wijzigen' : 'Invullen'}
                  </button>
                )}
                {qq.status === 'beoordeeld' && my && (correct ? <span className="chip bg-emerald-500 text-white"><Check size={12} /> +{qq.points}</span> : <span className="chip bg-red-500/30 text-red-200"><X size={12} /> 0</span>)}
              </div>
              {qq.status === 'beoordeeld' && (
                <p className="mt-3 text-sm text-white/70">
                  Juiste antwoord: <span className="font-semibold text-gold">{qq.correct_ids.map((id) => byId.get(id)?.name).join(', ')}</span>
                </p>
              )}
              {!open && top.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3 text-xs text-white/60">
                  <span>Groep koos:</span>
                  {top.map(([id, n]) => (
                    <span key={id} className="flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5"><Avatar p={byId.get(id)} size={16} />{byId.get(id)?.name} ({n})</span>
                  ))}
                </div>
              )}
              {open && <p className="mt-2 text-xs text-white/40">Wijzigen kan tot {formatDateTime(qq.deadline)}</p>}
            </div>
          )
        })}
      </div>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.question}>
        <ParticipantPicker participants={participants} selected={choice ? [choice] : []} onToggle={setChoice} />
        <button className="btn-primary mt-4 w-full" disabled={!choice || busy} onClick={save}>Opslaan</button>
      </Modal>
    </div>
  )
}
