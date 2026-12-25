import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { useApp } from '../../lib/app'
import { supabase, rpc, errMsg } from '../../lib/supabase'
import { computeStandings } from '../../lib/standings'
import { Section, toast } from '../../components/ui'
import { PhotoZip } from '../../components/PhotoZip'
import { BackupList } from '../../components/BackupList'

const TABLES = ['settings', 'participants', 'ski_stats', 'vote_categories', 'vote_rounds', 'vote_round_categories', 'vote_progress', 'round_results', 'prediction_questions', 'predictions', 'bonus_points', 'awards', 'photos', 'photo_likes', 'photo_comments', 'photo_of_day', 'expenses', 'expense_shares', 'activity', 'audit_log', 'points_ledger']

function download(name: string, content: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return ''
  const cols = Object.keys(rows[0])
  return '\uFEFF' + [cols.join(';'), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(';'))].join('\n')
}

export function ExportAdmin() {
  const { participants, ledger, today, settings } = useApp()
  const [busy, setBusy] = useState(false)
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')

  async function fetchAll(table: string) {
    const out: Record<string, unknown>[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select('*').range(from, from + 999)
      if (error) throw new Error(`${table}: ${error.message}`)
      out.push(...(data as Record<string, unknown>[]))
      if (!data || data.length < 1000) break
    }
    return out
  }

  async function exportJson() {
    setBusy(true)
    try {
      const result: Record<string, unknown> = { geexporteerd_op: new Date().toISOString() }
      for (const t of TABLES) result[t] = await fetchAll(t)
      download(`mwg2027-export-${stamp}.json`, JSON.stringify(result, null, 2), 'application/json')
      await rpc('admin_log', { p_action: 'export_json' })
      toast('Export gedownload')
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }
  function exportStandings() {
    const rows = computeStandings(participants, ledger, { today, base: settings?.start_points ?? 0 }).map((s) => {
      const by = (src: string) => ledger.filter((r) => r.participant_id === s.participant.id && r.source === src).reduce((a, r) => a + r.points, 0)
      return { positie: s.rank, naam: s.participant.name, totaal: s.points, stemrondes: by('stemmen'), voorspellingen: by('voorspellingen'), ski: by('ski'), awards: by('award'), bonus: by('bonus') }
    })
    download(`mwg2027-klassement-${stamp}.csv`, toCsv(rows), 'text/csv;charset=utf-8')
  }
  async function exportTableCsv(t: string) {
    try {
      download(`mwg2027-${t}-${stamp}.csv`, toCsv(await fetchAll(t)), 'text/csv;charset=utf-8')
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  return (
    <Section title="Gegevens exporteren">
      <div className="card space-y-3 p-4">
        <button className="btn-primary w-full" onClick={exportJson} disabled={busy}><FileDown size={18} /> {busy ? 'Bezig…' : 'Volledige back-up (JSON)'}</button>
        <button className="btn-ghost w-full" onClick={exportStandings}><FileDown size={18} /> Eindklassement (CSV / Excel)</button>
        <PhotoZip />
        <BackupList />
        <div>
          <span className="label">Losse tabel als CSV</span>
          <div className="flex flex-wrap gap-1.5">
            {['ski_stats', 'expenses', 'expense_shares', 'round_results', 'predictions', 'bonus_points', 'awards', 'points_ledger'].map((t) => (
              <button key={t} onClick={() => exportTableCsv(t)} className="chip bg-white/10 py-1.5">{t}</button>
            ))}
          </div>
        </div>
        <p className="text-xs text-white/40">Individuele stemmen worden nooit geëxporteerd (anonimiteit). Foto's download je per stuk in het album, of in bulk via Supabase → Storage.</p>
      </div>
    </Section>
  )
}
