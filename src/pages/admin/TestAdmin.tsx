import { Check, Trash2 } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../../lib/supabase'
import { Section, toast } from '../../components/ui'
import { timeAgo } from '../../lib/time'
import type { SurveyRow } from '../Survey'

type Feedback = { id: string; participant_id: string | null; kind: string; page: string | null; message: string; status: string; created_at: string }
type Usage = { page: string; views: number; users: number; days: number }
type ClientError = { id: number; created_at: string; participant_id: string | null; page: string | null; message: string | null; detail: string | null; agent: string | null }

const PAGE_NAMES: Record<string, string> = {
  '/': 'Home', '/klassement': 'Klassement', '/stemmen': 'Stemrondes', '/fotos': "Foto's", '/meer': 'Meer', '/ski': 'Mijn kilometers', '/voorspellingen': 'Voorspellingen',
  '/uitgaven': 'Uitgaven', '/profiel': 'Profielen', '/uitspraken': 'Quote van de Piste', '/domme-dingen': 'Domme dingen', '/bingo': 'Bingo', '/duels': 'Duels',
  '/drankjes': 'Drankjesteller', '/valmeter': 'Valmeter', '/vingeren': 'Vingeren & Vijfen', '/mexen': 'Mexen', '/wrapped': 'Wrapped', '/info': 'Reisinfo', '/pistes': 'Pistes', '/kaart': 'Kaart', '/prestaties': 'Prestaties', '/rad': 'Challenge rad',
  '/programma': 'Dagprogramma', '/paklijst': 'Paklijst', '/enquete': 'Enquête', '/beheer': 'Beheer', '/finale': 'Finale',
}

export function TestAdmin() {
  const { byId, settings, participants } = useApp()
  const data = useLive(['feedback', 'survey_responses'], async () => {
    const [fb, usage, errs, survey] = await Promise.all([
      q(supabase.from('feedback').select('*').order('created_at', { ascending: false })),
      rpc<Usage[]>('admin_usage').catch(() => [] as Usage[]),
      q(supabase.from('client_errors').select('*').order('created_at', { ascending: false }).limit(50)),
      q(supabase.from('survey_responses').select('*').order('updated_at', { ascending: false })),
    ])
    return { fb: fb as Feedback[], usage, errs: errs as ClientError[], survey: survey as SurveyRow[] }
  })
  const d = data.data
  const name = (id: string | null) => (id ? byId.get(id)?.name ?? '?' : 'onbekend')
  const active = participants.filter((p) => p.active).length

  async function setStatus(f: Feedback) {
    const r = await supabase.from('feedback').update({ status: f.status === 'gedaan' ? 'nieuw' : 'gedaan' }).eq('id', f.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function clearErrors() {
    const r = await supabase.from('client_errors').delete().gt('id', 0)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function toggleSurvey() {
    const r = await supabase.from('settings').update({ survey_open: !settings?.survey_open }).eq('id', 1)
    if (r.error) toast(errMsg(r.error), 'err')
  }

  const s = d?.survey ?? []
  const promoters = s.filter((x) => x.recommend >= 9).length
  const detractors = s.filter((x) => x.recommend <= 6).length
  const nps = s.length ? Math.round(((promoters - detractors) / s.length) * 100) : null
  const avg = s.length ? (s.reduce((a, x) => a + x.recommend, 0) / s.length).toFixed(1) : null
  const payCount = new Map<string, number>()
  s.forEach((x) => x.pay && payCount.set(x.pay, (payCount.get(x.pay) ?? 0) + 1))

  return (
    <div>
      <Section title={`Feedback (${d?.fb.filter((f) => f.status === 'nieuw').length ?? 0} nieuw)`}>
        <div className="grid gap-2">
          {(d?.fb ?? []).map((f) => (
            <div key={f.id} className={`card p-3 ${f.status === 'gedaan' ? 'opacity-50' : ''}`}>
              <div className="mb-1 flex items-center gap-2 text-xs text-white/50">
                <span className="chip bg-white/10">{f.kind === 'fout' ? '🐞 fout' : f.kind === 'idee' ? '💡 idee' : '💬 overig'}</span>
                <span>{name(f.participant_id)} · {f.page} · {timeAgo(f.created_at)}</span>
                <button className={`ml-auto rounded-lg p-1.5 ${f.status === 'gedaan' ? 'bg-emerald-500 text-white' : 'bg-white/10'}`} onClick={() => setStatus(f)} aria-label="Gedaan"><Check size={14} /></button>
              </div>
              <p className="whitespace-pre-line text-sm">{f.message}</p>
            </div>
          ))}
          {d && d.fb.length === 0 && <p className="card p-4 text-center text-sm text-white/50">Nog geen feedback. Iedereen kan het rondje 💬-knopje rechtsonder gebruiken.</p>}
        </div>
      </Section>

      <Section title="Enquête">
        <div className="card space-y-3 p-4">
          <div className="flex items-center gap-3">
            <p className="flex-1 text-sm text-white/70">Gaat vanzelf open op de laatste twee dagen. Je kunt hem ook nu al openen om te testen.</p>
            <button className={settings?.survey_open ? 'btn-ghost btn-sm' : 'btn-primary btn-sm'} onClick={toggleSurvey}>{settings?.survey_open ? 'Sluiten' : 'Nu openen'}</button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-white/5 p-2"><p className="h-display text-2xl">{s.length}/{active}</p><p className="text-[11px] text-ice-300">ingevuld</p></div>
            <div className="rounded-2xl bg-white/5 p-2"><p className="h-display text-2xl">{avg ?? '–'}</p><p className="text-[11px] text-ice-300">gem. cijfer</p></div>
            <div className="rounded-2xl bg-white/5 p-2"><p className="h-display text-2xl">{nps ?? '–'}</p><p className="text-[11px] text-ice-300">NPS (−100 t/m 100)</p></div>
          </div>
          {payCount.size > 0 && <p className="text-sm text-white/70">Betalen: {[...payCount].map(([k, n]) => `${k} (${n})`).join(' · ')}</p>}
          {s.map((x) => (
            <div key={x.participant_id} className="rounded-2xl bg-white/5 p-3 text-sm">
              <p className="mb-1 font-semibold">{name(x.participant_id)} · {x.recommend}/10{x.pay ? ` · ${x.pay}` : ''}</p>
              {x.favorite && <p><span className="text-ice-300">Leukst:</span> {x.favorite}</p>}
              {x.improve && <p><span className="text-ice-300">Beter:</span> {x.improve}</p>}
              {x.missing && <p><span className="text-ice-300">Gemist:</span> {x.missing}</p>}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Gebruik per onderdeel">
        <div className="card divide-y divide-white/5">
          <div className="flex px-4 py-2 text-xs text-white/50"><span className="flex-1">Onderdeel</span><span className="w-16 text-right">mensen</span><span className="w-16 text-right">bezoeken</span></div>
          {(d?.usage ?? []).map((u) => (
            <div key={u.page} className="flex items-center px-4 py-2 text-sm">
              <span className="flex-1">{PAGE_NAMES[u.page] ?? u.page}</span>
              <span className="w-16 text-right font-semibold">{u.users}</span>
              <span className="w-16 text-right text-white/60">{u.views}</span>
            </div>
          ))}
          {d && d.usage.length === 0 && <p className="p-4 text-center text-sm text-white/50">Nog geen gegevens.</p>}
        </div>
        <p className="mt-1 px-1 text-xs text-white/40">Telt hoe vaak een onderdeel wordt geopend. Je ziet alleen totalen, niet wie wat bekeek.</p>
      </Section>

      <Section title={`Foutmeldingen (${d?.errs.length ?? 0})`}>
        <div className="grid gap-2">
          {(d?.errs ?? []).map((e) => (
            <details key={e.id} className="card p-3 text-sm">
              <summary className="cursor-pointer"><span className="text-red-300">{e.message}</span> <span className="text-xs text-white/40">· {name(e.participant_id)} · {e.page} · {timeAgo(e.created_at)}</span></summary>
              <pre className="mt-2 whitespace-pre-wrap break-all text-[11px] text-white/50">{e.detail}{'\n'}{e.agent}</pre>
            </details>
          ))}
          {d && d.errs.length === 0 && <p className="card p-4 text-center text-sm text-white/50">Geen fouten. 🎉</p>}
          {d && d.errs.length > 0 && <button className="btn-ghost btn-sm" onClick={clearErrors}><Trash2 size={14} /> Alles wissen</button>}
        </div>
      </Section>
    </div>
  )
}
