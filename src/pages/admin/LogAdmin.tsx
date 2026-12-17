import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q } from '../../lib/supabase'
import type { AuditRow } from '../../lib/types'
import { Section, Spinner } from '../../components/ui'
import { formatDateTime } from '../../lib/time'

const actionNl: Record<string, string> = { insert: 'toegevoegd', update: 'gewijzigd', delete: 'verwijderd', pincode_reset: 'pincode gereset', pincodelijst_gewist: 'pincodelijst gewist', alle_speldata_gewist: 'alle spelgegevens gewist', export_json: 'export gemaakt' }
const tableNl: Record<string, string> = { participants: 'deelnemer', ski_stats: 'skistatistiek', vote_categories: 'stemcategorie', vote_rounds: 'stemronde', prediction_questions: 'voorspellingsvraag', bonus_points: 'bonuspunten', awards: 'award', photos: 'foto', photo_comments: 'reactie', photo_of_day: 'foto van de dag', expenses: 'uitgave', settings: 'instellingen' }

export function LogAdmin() {
  const { byId } = useApp()
  const data = useLive([], async () => (await q(supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(300))) as AuditRow[])
  if (!data.data) return <Spinner />
  return (
    <Section title="Logboek van wijzigingen en correcties" action={<button className="btn-ghost btn-sm" onClick={data.reload}>Vernieuwen</button>}>
      <div className="card divide-y divide-white/5">
        {data.data.map((r) => (
          <details key={r.id} className="px-4 py-2.5 text-sm">
            <summary className="cursor-pointer list-none">
              <span className="text-white/50">{formatDateTime(r.created_at)}</span> · <b>{r.actor_id ? byId.get(r.actor_id)?.name ?? 'onbekend' : 'systeem'}</b> — {r.table_name ? `${tableNl[r.table_name] ?? r.table_name} ` : ''}{actionNl[r.action] ?? r.action}
            </summary>
            {r.details != null && <pre className="mt-2 max-h-60 overflow-auto rounded-xl bg-navy-950/60 p-2 text-[11px] text-white/70">{JSON.stringify(r.details, null, 2)}</pre>}
          </details>
        ))}
        {data.data.length === 0 && <p className="p-4 text-center text-sm text-white/50">Nog geen registraties.</p>}
      </div>
    </Section>
  )
}
