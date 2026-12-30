import { useEffect, useState } from 'react'
import { Trash2, Bell } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../../lib/supabase'
import type { BingoItem, Challenge, DuoTask, FineType, WheelItem } from '../../lib/types'
import { Section, toast, useConfirm } from '../../components/ui'
import { euro, parseEuro } from '../../lib/format'
import { formatDay } from '../../lib/time'


// Dagopdrachten, duo-opdrachten en de boetepot zijn verborgen (keuze Faissal, 22 dec). Op true zetten om terug te halen.
const SHOW_HIDDEN_EXTRAS = false

// Door Faissal gekozen nieuwe opdrachten (30 dec). Beheer zet ze met één tik op het rad.
const NEW_WHEEL: string[] = [
  'Maak een groepsselfie met minstens 3 vreemden erop',
  'Verzin een yel en doe die samen met een andere groep',
  'Wees 15 minuten de butler van iemand die de groep kiest',
  'Draai nog een keer, en doe beide opdrachten 😈',
]

export function GamesAdmin() {
  const { days, settings, today } = useApp()
  const [duelLimit, setDuelLimit] = useState<number | null>(null)
  const limitValue = duelLimit ?? settings?.duel_daily_limit ?? 2
  async function makeDailyDuels() {
    try {
      const r = await rpc<{ made: number }>('admin_make_daily_duels', { p_day: today })
      toast(`${r.made} duels geloot ⚔️`)
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }
  async function saveDuelLimit(n: number) {
    setDuelLimit(n)
    const r = await supabase.from('settings').update({ duel_daily_limit: n }).eq('id', 1)
    if (r.error) toast(errMsg(r.error), 'err')
    else toast(n === 0 ? 'Geen limiet meer op duels' : `Maximaal ${n}× per dag uitdagen`)
  }
  const confirm = useConfirm()
  const data = useLive(['daily_challenges', 'bingo_items', 'fine_types', 'bingo_cards', 'wheel_items', 'duo_tasks'], async () => {
    const [ch, items, ft, cards, wheel, duo] = await Promise.all([
      q(supabase.from('daily_challenges').select('*').order('day').order('created_at')),
      q(supabase.from('bingo_items').select('*').order('created_at')),
      q(supabase.from('fine_types').select('*').order('sort')),
      q(supabase.from('bingo_cards').select('participant_id')),
      q(supabase.from('wheel_items').select('*').order('created_at')),
      q(supabase.from('duo_tasks').select('*').order('created_at')),
    ])
    return { ch: ch as Challenge[], items: items as BingoItem[], ft: ft as FineType[], cards: (cards as unknown[]).length, wheel: wheel as WheelItem[], duo: duo as DuoTask[] }
  })
  const [subs, setSubs] = useState<number | null>(null)
  useEffect(() => {
    rpc<number>('push_subscriber_count').then(setSubs).catch(() => {})
  }, [])

  // formulieren
  const [cDay, setCDay] = useState(days[0] ?? '')
  const [cTitle, setCTitle] = useState('')
  const [cDesc, setCDesc] = useState('')
  const [cPts, setCPts] = useState(3)
  const [bText, setBText] = useState('')
  const [wText, setWText] = useState('')
  const [dText, setDText] = useState('')
  const [fName, setFName] = useState('')
  const [fEmoji, setFEmoji] = useState('💸')
  const [fAmount, setFAmount] = useState('1,00')

  async function run(p: PromiseLike<{ error: unknown }>, ok?: string) {
    const r = await p
    if (r.error) toast(errMsg(r.error), 'err')
    else if (ok) toast(ok)
    data.reload()
  }
  async function testPush() {
    try {
      await rpc('admin_test_push')
      toast('Testmelding verstuurd 🔔')
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }
  async function resetBingo() {
    if (!(await confirm.ask('Alle bingokaarten opnieuw schudden? Iedereen krijgt een nieuwe kaart en alle afgestreepte vakjes en bingo-punten verdwijnen.'))) return
    try {
      await rpc('admin_reset_bingo')
      toast('Bingokaarten geschud')
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  if (!data.data) return null
  const { ch, items, ft, cards, wheel, duo } = data.data
  const simpleList = (table: 'wheel_items' | 'duo_tasks', rows: { id: string; text: string; active: boolean }[], value: string, setValue: (v: string) => void, placeholder: string, max: number) => (
    <>
      <div className="card divide-y divide-white/5">
        {rows.map((i) => (
          <div key={i.id} className={`flex items-center gap-2 px-3 py-2 ${i.active ? '' : 'opacity-50'}`}>
            <input className="input flex-1 py-1.5 text-sm" defaultValue={i.text} onBlur={(e) => e.target.value.trim() !== i.text && run(supabase.from(table).update({ text: e.target.value.trim() }).eq('id', i.id))} />
            <button className={`btn btn-sm ${i.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10'}`} onClick={() => run(supabase.from(table).update({ active: !i.active }).eq('id', i.id))}>{i.active ? 'Aan' : 'Uit'}</button>
            <button className="p-1.5 text-red-300" onClick={async () => (await confirm.ask('Verwijderen?')) && run(supabase.from(table).delete().eq('id', i.id))} aria-label="Verwijderen"><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim().length < 3) return; run(supabase.from(table).insert({ text: value.trim() })); setValue('') }}>
        <input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} maxLength={max} />
        <button className="btn-primary">+</button>
      </form>
    </>
  )
  const activeItems = items.filter((i) => i.active).length

  return (
    <div>
      {confirm.node}
      <Section title="Pushmeldingen">
        <div className="card flex items-center gap-3 p-4 text-sm">
          <Bell className="text-ice-300" />
          <p className="flex-1">{subs === null ? '…' : `${subs} deelnemer${subs === 1 ? '' : 's'} ontvangt meldingen.`} Meldingen gaan uit bij stemrondes, uitslagen, mededelingen, de ochtendvragen (08:00), duels, bingo's en domme dingen.</p>
          <button className="btn-ghost btn-sm" onClick={testPush}>Test</button>
        </div>
      </Section>

      <Section title="Duels">
        <div className="card p-4 text-sm">
          <p className="mb-2">Elke ochtend om 08:00 loot de app automatisch de duels van de dag. Wil je ze nu al loten (bijvoorbeeld op de eerste dag)?</p>
          <button className="btn-ghost btn-sm mb-4 w-full" onClick={makeDailyDuels}>⚔️ Duels van vandaag nu loten</button>
          <p className="mb-2">Hoe vaak mag iemand per dag uitgedaagd worden? Geweigerde, geannuleerde en dagduels tellen niet mee.</p>
          <div className="flex gap-2">
            {[1, 2, 3, 5, 0].map((n) => (
              <button key={n} onClick={() => saveDuelLimit(n)} className={`btn btn-sm flex-1 ${limitValue === n ? 'bg-orange-500' : 'bg-white/10'}`}>{n === 0 ? 'Onbeperkt' : `${n}×`}</button>
            ))}
          </div>
        </div>
      </Section>

      {SHOW_HIDDEN_EXTRAS && (
      <Section title="Dagopdrachten">
        <div className="card divide-y divide-white/5">
          {ch.map((c) => (
            <div key={c.id} className="flex items-start gap-2 px-3 py-2.5">
              <div className="flex-1">
                <p className="text-xs text-ice-300">{formatDay(c.day)}</p>
                <input className="input py-1.5" defaultValue={c.title} onBlur={(e) => e.target.value.trim() !== c.title && run(supabase.from('daily_challenges').update({ title: e.target.value.trim() }).eq('id', c.id))} />
                <input className="input mt-1 py-1.5 text-sm" defaultValue={c.description ?? ''} placeholder="Uitleg" onBlur={(e) => e.target.value.trim() !== (c.description ?? '') && run(supabase.from('daily_challenges').update({ description: e.target.value.trim() || null }).eq('id', c.id))} />
              </div>
              <input type="number" min={0} max={20} className="input w-16 py-1.5" defaultValue={c.points} onBlur={(e) => Number(e.target.value) !== c.points && run(supabase.from('daily_challenges').update({ points: Number(e.target.value) }).eq('id', c.id))} aria-label="Punten" />
              <button className="p-1.5 text-red-300" onClick={async () => (await confirm.ask(`Opdracht “${c.title}” verwijderen, inclusief inzendingen?`)) && run(supabase.from('daily_challenges').delete().eq('id', c.id))} aria-label="Verwijderen"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        <form
          className="card mt-3 grid gap-2 p-3"
          onSubmit={(e) => {
            e.preventDefault()
            run(supabase.from('daily_challenges').insert({ day: cDay, title: cTitle.trim(), description: cDesc.trim() || null, points: cPts }), 'Opdracht toegevoegd')
            setCTitle('')
            setCDesc('')
          }}
        >
          <div className="flex gap-2">
            <select className="input" value={cDay} onChange={(e) => setCDay(e.target.value)}>{days.map((d) => <option key={d} value={d}>{formatDay(d)}</option>)}</select>
            <input type="number" min={0} max={20} className="input w-20" value={cPts} onChange={(e) => setCPts(Number(e.target.value))} aria-label="Punten" />
          </div>
          <input className="input" value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Nieuwe opdracht" minLength={3} maxLength={120} required />
          <input className="input" value={cDesc} onChange={(e) => setCDesc(e.target.value)} placeholder="Uitleg (optioneel)" maxLength={400} />
          <button className="btn-primary">Opdracht toevoegen</button>
        </form>
        <p className="mt-2 px-1 text-xs text-white/40">Een opdracht wordt pas op zijn dag zichtbaar voor de groep (om 08:00 komt er ook een melding). Inzendingen keur je goed op de pagina Dagopdrachten.</p>
      </Section>
      )}

      <Section title={`Bingovakjes (${activeItems} actief, minimaal 16)`}>
        <div className="card divide-y divide-white/5">
          {items.map((i) => (
            <div key={i.id} className={`flex items-center gap-2 px-3 py-2 ${i.active ? '' : 'opacity-50'}`}>
              <input className="input flex-1 py-1.5 text-sm" defaultValue={i.text} onBlur={(e) => e.target.value.trim() !== i.text && run(supabase.from('bingo_items').update({ text: e.target.value.trim() }).eq('id', i.id))} />
              <button className={`btn btn-sm ${i.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10'}`} onClick={() => run(supabase.from('bingo_items').update({ active: !i.active }).eq('id', i.id))}>{i.active ? 'Aan' : 'Uit'}</button>
              <button className="p-1.5 text-red-300" onClick={async () => (await confirm.ask('Vakje verwijderen? Het verdwijnt ook van kaarten waar het al op staat. Tip: zet het liever uit.')) && run(supabase.from('bingo_items').delete().eq('id', i.id))} aria-label="Verwijderen"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (bText.trim().length < 2) return; run(supabase.from('bingo_items').insert({ text: bText.trim() })); setBText('') }}>
          <input className="input" value={bText} onChange={(e) => setBText(e.target.value)} placeholder="Nieuw vakje, bv. Iemand verliest zijn skipas" maxLength={80} />
          <button className="btn-primary">+</button>
        </form>
        <div className="card mt-3 flex items-center gap-3 p-3 text-sm">
          <p className="flex-1 text-white/70">{cards} deelnemer{cards === 1 ? ' heeft' : 's hebben'} al een kaart. Nieuwe vakjes komen alleen op nieuwe kaarten.</p>
          <button className="btn-ghost btn-sm" onClick={resetBingo}>Kaarten schudden</button>
        </div>
      </Section>

      <Section title={`Challenge rad (${wheel.filter((w) => w.active).length} actief)`}>
        {(() => {
          const missing = NEW_WHEEL.filter((t) => !wheel.some((w) => w.text === t))
          return missing.length ? (
            <div className="card mb-3 space-y-2 p-3 text-sm">
              <p className="font-semibold">✨ {missing.length} nieuwe {missing.length === 1 ? 'opdracht' : 'opdrachten'} die je hebt gekozen</p>
              <ul className="list-disc space-y-0.5 pl-5 text-white/70">{missing.map((t) => <li key={t}>{t}</li>)}</ul>
              <button className="btn-primary w-full" onClick={() => run(supabase.from('wheel_items').insert(missing.map((text) => ({ text }))))}>Op het rad zetten</button>
            </div>
          ) : null
        })()}
        {simpleList('wheel_items', wheel, wText, setWText, 'Nieuwe opdracht voor het rad', 120)}
      </Section>

      {SHOW_HIDDEN_EXTRAS && (
      <Section title={`Duo-opdrachten (${duo.filter((w) => w.active).length} actief)`}>
        {simpleList('duo_tasks', duo, dText, setDText, 'Nieuwe duo-opdracht', 200)}
        <p className="mt-2 px-1 text-xs text-white/40">Elke ochtend om 08:00 worden er tijdens de vakantie automatisch duo's gemaakt met een willekeurige opdracht uit deze lijst. Indelen en beoordelen doe je op de pagina Duo-opdrachten.</p>
      </Section>
      )}

      {SHOW_HIDDEN_EXTRAS && (
      <Section title="Boetesoorten">
        <div className="card divide-y divide-white/5">
          {ft.map((f) => (
            <div key={f.id} className={`flex items-center gap-2 px-3 py-2 ${f.active ? '' : 'opacity-50'}`}>
              <span>{f.emoji}</span>
              <input className="input flex-1 py-1.5 text-sm" defaultValue={f.name} onBlur={(e) => e.target.value.trim() !== f.name && run(supabase.from('fine_types').update({ name: e.target.value.trim() }).eq('id', f.id))} />
              <input className="input w-20 py-1.5 text-sm" defaultValue={(f.amount_cents / 100).toFixed(2).replace('.', ',')} onBlur={(e) => { const c = parseEuro(e.target.value); if (c !== null && c !== f.amount_cents) run(supabase.from('fine_types').update({ amount_cents: c }).eq('id', f.id)) }} aria-label="Bedrag" />
              <button className={`btn btn-sm ${f.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10'}`} onClick={() => run(supabase.from('fine_types').update({ active: !f.active }).eq('id', f.id))}>{f.active ? 'Aan' : 'Uit'}</button>
              <button className="p-1.5 text-red-300" onClick={async () => (await confirm.ask(`Boetesoort “${f.name}” verwijderen? Uitgedeelde boetes blijven staan.`)) && run(supabase.from('fine_types').delete().eq('id', f.id))} aria-label="Verwijderen"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const c = parseEuro(fAmount)
            if (c === null || fName.trim().length < 2) return toast('Vul een naam en bedrag in', 'err')
            run(supabase.from('fine_types').insert({ name: fName.trim(), emoji: fEmoji || '💸', amount_cents: c, sort: ft.length + 1 }), `Boetesoort toegevoegd (${euro(c)})`)
            setFName('')
          }}
        >
          <input className="input w-14 text-center" value={fEmoji} onChange={(e) => setFEmoji(e.target.value)} maxLength={4} aria-label="Emoji" />
          <input className="input" value={fName} onChange={(e) => setFName(e.target.value)} placeholder="Nieuwe boete" maxLength={80} />
          <input className="input w-20" value={fAmount} onChange={(e) => setFAmount(e.target.value)} inputMode="decimal" aria-label="Bedrag" />
          <button className="btn-primary">+</button>
        </form>
      </Section>
      )}
    </div>
  )
}
