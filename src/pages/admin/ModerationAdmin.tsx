import { Link } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q, errMsg } from '../../lib/supabase'
import type { Activity, PhotoComment } from '../../lib/types'
import { Avatar, Section, toast, useConfirm } from '../../components/ui'
import { timeAgo } from '../../lib/time'

export function ModerationAdmin() {
  const { byId } = useApp()
  const confirm = useConfirm()
  const data = useLive(['photo_comments', 'activity'], async () => {
    const [c, a] = await Promise.all([
      q(supabase.from('photo_comments').select('*').order('created_at', { ascending: false }).limit(100)),
      q(supabase.from('activity').select('*').order('created_at', { ascending: false }).limit(50)),
    ])
    return { comments: c as PhotoComment[], activity: a as Activity[] }
  })
  async function del(table: 'photo_comments' | 'activity', id: string | number) {
    if (!(await confirm.ask('Definitief verwijderen?'))) return
    const r = await supabase.from(table).delete().eq('id', id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  return (
    <div>
      {confirm.node}
      <div className="card mb-4 p-4 text-sm text-white/70">
        📸 Foto's modereer je direct in het <Link className="text-orange-400 underline" to="/fotos">fotoalbum</Link>: open een foto en tik op het prullenbakje. Als beheerder kun je daar ook de <b>foto van de dag</b> kiezen. Uitgaven corrigeer je via <Link className="text-orange-400 underline" to="/uitgaven">Uitgaven</Link> (beheerders mogen alles wijzigen).
      </div>
      <Section title="Laatste reacties">
        <div className="card divide-y divide-white/5">
          {(data.data?.comments ?? []).map((c) => (
            <div key={c.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
              <Avatar p={byId.get(c.participant_id)} size={28} />
              <div className="flex-1">
                <p><b>{byId.get(c.participant_id)?.name}</b> <span className="text-white/40">· {timeAgo(c.created_at)}</span></p>
                <p className="text-white/80">{c.body}</p>
                <Link to={`/fotos?foto=${c.photo_id}`} className="text-xs text-ice-300">Bekijk foto</Link>
              </div>
              <button onClick={() => del('photo_comments', c.id)} className="p-1 text-red-300" aria-label="Verwijderen"><Trash2 size={16} /></button>
            </div>
          ))}
          {data.data?.comments.length === 0 && <p className="p-3 text-center text-sm text-white/50">Nog geen reacties.</p>}
        </div>
      </Section>
      <Section title="Activiteitenfeed">
        <div className="card divide-y divide-white/5">
          {(data.data?.activity ?? []).map((a) => (
            <div key={a.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1">{a.message} <span className="text-white/40">· {timeAgo(a.created_at)}</span></span>
              <button onClick={() => del('activity', a.id)} className="p-1 text-red-300" aria-label="Verwijderen"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      </Section>
    </div>
  )
}
