import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PartyPopper, Megaphone, Tv } from 'lucide-react'
import { useApp } from '../../lib/app'
import { supabase, rpc, errMsg } from '../../lib/supabase'
import { Section, toast, useConfirm } from '../../components/ui'

export function SettingsAdmin() {
  const { settings } = useApp()
  const confirm = useConfirm()
  const [msg, setMsg] = useState('')
  const [start, setStart] = useState(settings?.trip_start ?? '')
  const [end, setEnd] = useState(settings?.trip_end ?? '')
  const [ret, setRet] = useState(settings?.return_at ? new Date(settings.return_at).toLocaleString('sv-SE', { timeZone: 'Europe/Vienna' }).slice(0, 16).replace(' ', 'T') : '2027-01-16T08:00')
  const [wipeText, setWipeText] = useState('')

  async function toggleFinale() {
    const on = !settings?.finale_active
    if (!(await confirm.ask(on ? 'De Finaleavond activeren? Alle deelnemers krijgen een melding en kunnen de Awardshow openen.' : 'De Finaleavond weer uitzetten?'))) return
    const r = await supabase.from('settings').update({ finale_active: on, updated_at: new Date().toISOString() }).eq('id', 1)
    if (r.error) return toast(errMsg(r.error), 'err')
    if (on) await rpc('admin_announce', { p_message: '🎉 De Finaleavond is begonnen! Open de Awardshow.' }).catch(() => {})
    toast(on ? 'Finaleavond geactiveerd 🎉' : 'Finaleavond uitgezet')
  }
  async function setDumb(status: string, question: string) {
    if (!(await confirm.ask(question))) return
    const r = await supabase.from('settings').update({ dumb_voting: status }).eq('id', 1)
    if (r.error) return toast(errMsg(r.error), 'err')
    if (status === 'open') await rpc('admin_announce', { p_message: '🤦 De stemming over de domste actie van de vakantie is geopend!' }).catch(() => {})
    if (status === 'gepubliceerd') await rpc('admin_announce', { p_message: '🏆 De domste actie van de vakantie is bekend!' }).catch(() => {})
    toast('Bijgewerkt')
  }
  async function announce(e: React.FormEvent) {
    e.preventDefault()
    if (!msg.trim()) return
    try {
      await rpc('admin_announce', { p_message: `📣 ${msg.trim()}` })
      toast('Mededeling geplaatst')
      setMsg('')
    } catch (err) {
      toast(errMsg(err), 'err')
    }
  }
  async function saveDates(e: React.FormEvent) {
    e.preventDefault()
    if (!start || !end || end < start) return toast('Controleer de data', 'err')
    const r = await supabase.from('settings').update({ trip_start: start, trip_end: end, ...(ret ? { return_at: `${ret}:00+01:00` } : {}), updated_at: new Date().toISOString() }).eq('id', 1)
    if (r.error) toast(errMsg(r.error), 'err')
    else toast('Data opgeslagen')
  }
  async function wipe() {
    if (wipeText !== 'WISSEN') return toast('Typ WISSEN om te bevestigen', 'err')
    if (!(await confirm.ask('Alle spelgegevens (ski, stemmen, voorspellingsantwoorden, foto’s, uitgaven, punten, activiteit) definitief wissen? Deelnemers, pincodes, categorieën en vragen blijven bewaard.'))) return
    try {
      // Eerst de fotobestanden via de Storage-API verwijderen, daarna de gegevens.
      const { data: photos } = await supabase.from('photos').select('path,thumb_path')
      const paths = (photos ?? []).flatMap((p) => [p.path, p.thumb_path])
      for (let i = 0; i < paths.length; i += 100) await supabase.storage.from('photos').remove(paths.slice(i, i + 100))
      await rpc('admin_clear_game_data')
      toast('Alle spelgegevens gewist')
      setWipeText('')
    } catch (err) {
      toast(errMsg(err), 'err')
    }
  }

  return (
    <div>
      {confirm.node}
      <Section title="Finaleavond">
        <div className="card p-4">
          <p className="mb-3 text-sm text-white/70">Activeer op de laatste avond de Awardshow. Zet de app daarna op een tv (bijv. via een laptop met HDMI of scherm delen) en open <b>/finale</b>. Bladeren met de pijltjestoetsen, spatiebalk of de knoppen.</p>
          <div className="flex flex-wrap gap-2">
            <button className={settings?.finale_active ? 'btn-ghost' : 'btn-primary'} onClick={toggleFinale}><PartyPopper size={18} /> {settings?.finale_active ? 'Finale uitzetten' : 'Finaleavond activeren'}</button>
            <Link to="/finale" className="btn-ghost"><Tv size={18} /> {settings?.finale_active ? 'Open Awardshow' : 'Voorvertoning'}</Link>
          </div>
        </div>
      </Section>
      <Section title="Domme dingen — eindstemming">
        <div className="card p-4">
          <p className="mb-3 text-sm text-white/70">Status: <b>{settings?.dumb_voting}</b>. Zodra de stemming open is, kan niemand meer items toevoegen. Iedereen heeft één anonieme stem.</p>
          <div className="flex flex-wrap gap-2">
            {settings?.dumb_voting === 'dicht' && <button className="btn-primary btn-sm" onClick={() => setDumb('open', 'De stemming over de domme-dingenlijst openen?')}>Stemming openen</button>}
            {settings?.dumb_voting === 'open' && <button className="btn-primary btn-sm" onClick={() => setDumb('gesloten', 'De stemming sluiten?')}>Stemming sluiten</button>}
            {settings?.dumb_voting === 'open' && <button className="btn-ghost btn-sm" onClick={() => setDumb('dicht', 'Terug naar verzamelen? Uitgebrachte stemmen blijven staan.')}>Terug naar verzamelen</button>}
            {settings?.dumb_voting === 'gesloten' && <button className="btn-primary btn-sm" onClick={() => setDumb('gepubliceerd', 'De uitslag aan iedereen tonen?')}>Uitslag bekendmaken 🏆</button>}
            {settings?.dumb_voting === 'gesloten' && <button className="btn-ghost btn-sm" onClick={() => setDumb('open', 'Stemming heropenen?')}>Heropenen</button>}
            {settings?.dumb_voting === 'gepubliceerd' && <button className="btn-ghost btn-sm" onClick={() => setDumb('gesloten', 'Uitslag weer verbergen?')}>Uitslag verbergen</button>}
          </div>
        </div>
      </Section>
      <Section title="Mededeling aan de groep">
        <form onSubmit={announce} className="card flex gap-2 p-4">
          <input className="input" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Bv. Om 16:00 verzamelen bij de Penkenbahn!" maxLength={200} />
          <button className="btn-primary"><Megaphone size={18} /></button>
        </form>
      </Section>
      <Section title="Vakantiedata">
        <form onSubmit={saveDates} className="card grid grid-cols-2 gap-3 p-4">
          <label className="block"><span className="label">Eerste dag</span><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="block"><span className="label">Laatste dag</span><input type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          <label className="col-span-2 block"><span className="label">Vertrek naar huis (voor het aftellen, tijd in Oostenrijk)</span><input type="datetime-local" className="input" value={ret} onChange={(e) => setRet(e.target.value)} /></label>
          <button className="btn-ghost col-span-2">Opslaan</button>
        </form>
      </Section>
      <Section title="Gevarenzone">
        <div className="card space-y-3 border-red-500/30 p-4">
          <p className="text-sm text-white/70">Wis alle test- en spelgegevens, bijvoorbeeld vlak voor vertrek. Typ <b>WISSEN</b> om te bevestigen.</p>
          <input className="input" value={wipeText} onChange={(e) => setWipeText(e.target.value)} placeholder="WISSEN" />
          <button className="btn-danger w-full" onClick={wipe} disabled={wipeText !== 'WISSEN'}>Alle spelgegevens wissen</button>
        </div>
      </Section>
    </div>
  )
}
