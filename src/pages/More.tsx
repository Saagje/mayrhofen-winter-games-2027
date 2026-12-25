import { Link } from 'react-router-dom'
import { Dices, Hand, PersonStanding, CalendarClock, Backpack, ClipboardCheck, Info as InfoIcon, MountainSnow as Snow, Map as MapIcon, Medal, Disc3, Grid3x3, Swords, Beer, Sparkles, MessageSquareQuote, Frown, MountainSnow, CircleHelp, Wallet, UserRound, ShieldCheck, PartyPopper, ChevronRight, LogOut, Share2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { Avatar, PageHeader, toast } from '../components/ui'
import { PushToggle } from '../components/PushToggle'
import { openIntro } from '../components/Intro'
import { surveyOpen } from './Survey'

export default function More() {
  const { me, logout, settings, today } = useApp()
  const items = [
    ...(surveyOpen(settings, today) ? [{ to: '/enquete', icon: ClipboardCheck, label: 'Enquête: hoe was de app?', sub: '5 korte vragen, help ons verbeteren' }] : []),
    { to: '/programma', icon: CalendarClock, label: 'Dagprogramma', sub: 'Wat staat er wanneer gepland' },
    { to: '/paklijst', icon: Backpack, label: 'Paklijst', sub: 'Vink af wat in je tas zit' },
    { to: '/pistes', icon: Snow, label: 'Pistes & condities', sub: 'Liften, pistes, sneeuw en lawinegevaar' },
    { to: '/kaart', icon: MapIcon, label: 'Kaart', sub: 'Waar is iedereen + favoriete plekken' },
    { to: '/info', icon: InfoIcon, label: 'Reisinfo', sub: 'Verblijf, skipas, noodnummers' },
    { to: '/bingo', icon: Grid3x3, label: 'Mijn bingo kaart', sub: 'Streep af wat je ziet gebeuren' },
    { to: '/rad', icon: Disc3, label: 'Challenge rad', sub: 'Draai en doe wat het rad zegt' },
    { to: '/prestaties', icon: Medal, label: 'Prestaties', sub: 'Verdien badges' },
    { to: '/duels', icon: Swords, label: 'Duels', sub: 'Daag iemand uit' },
    { to: '/drankjes', icon: Beer, label: 'Drankjesteller', sub: 'Wie wordt de drankkoning?' },
    { to: '/valmeter', icon: PersonStanding, label: 'Valmeter', sub: 'Wie gaat het vaakst onderuit?' },
    { to: '/vingeren', icon: Hand, label: 'Vingeren & Vijfen', sub: 'Laatste verliest en draait aan het rad' },
    { to: '/mexen', icon: Dices, label: 'Mexen', sub: 'Dobbelen met 2 stenen, laagste verliest' },
    { to: '/uitspraken', icon: MessageSquareQuote, label: 'Quote van de Piste', sub: 'Het gouden boekje met uitspraken' },
    { to: '/domme-dingen', icon: Frown, label: 'Domme dingen', sub: settings?.dumb_voting === 'open' ? 'Stemming is open!' : 'De lijst der schande' },
    { to: '/ski', icon: MountainSnow, label: 'Mijn kilometers', sub: 'Je skidag invullen en dag-/weekklassementen' },
    { to: '/voorspellingen', icon: CircleHelp, label: 'Voorspellingen', sub: 'Wie wordt de pistenkoning?' },
    { to: '/uitgaven', icon: Wallet, label: 'Uitgaven', sub: 'Wie betaalt wat' },
    { to: `/profiel/${me?.id}`, icon: UserRound, label: 'Mijn profiel', sub: 'Foto, bijnaam en pincode' },
    { to: '/wrapped', icon: Sparkles, label: 'Jouw week (Wrapped)', sub: settings && settings.trip_end <= new Date().toISOString().slice(0, 10) ? 'Bekijk en deel je weekoverzicht' : 'Komt op de laatste dag' },
    { to: '/finale', icon: PartyPopper, label: 'Finaleavond', sub: settings?.finale_active ? 'Nu live!' : me?.is_admin ? 'Voorvertoning (alleen beheer)' : 'Wordt op de laatste avond geopend' },
    ...(me?.is_admin ? [{ to: '/beheer', icon: ShieldCheck, label: 'Beheer', sub: 'Deelnemers, rondes, punten en meer' }] : []),
  ]
  async function share() {
    const url = window.location.origin
    try {
      if (navigator.share) await navigator.share({ title: 'Mayrhofen Winter Games 2027', text: 'Doe mee met de Mayrhofen Winter Games 2027! 🏔️', url })
      else {
        await navigator.clipboard.writeText(url)
        toast('Link gekopieerd')
      }
    } catch {
      /* geannuleerd */
    }
  }
  return (
    <div>
      <PageHeader title="Meer" />
      <Link to={`/profiel/${me?.id}`} className="card mb-4 flex items-center gap-3 p-4">
        <Avatar p={me} size={52} ring="ice" />
        <div className="flex-1"><p className="font-bold">{me?.name}</p><p className="text-sm text-white/50">Bekijk je profiel</p></div>
        <ChevronRight className="text-white/40" />
      </Link>
      <div className="card mb-4 divide-y divide-white/5">
        {items.map(({ to, icon: Icon, label, sub }) => (
          <Link key={to} to={to} className="flex items-center gap-3 px-4 py-3.5">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-ice-400/15 text-ice-300"><Icon size={20} /></span>
            <div className="flex-1"><p className="font-semibold">{label}</p><p className="text-xs text-white/50">{sub}</p></div>
            <ChevronRight size={18} className="text-white/30" />
          </Link>
        ))}
      </div>
      <button onClick={openIntro} className="card mb-4 flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="grid h-10 w-10 place-items-center rounded-2xl bg-orange-500/15 text-xl">💡</span>
        <div className="flex-1"><p className="font-semibold">Uitleg van de app</p><p className="text-xs text-white/50">Punten, duels en wat er elke dag gebeurt</p></div>
        <ChevronRight size={18} className="text-white/30" />
      </button>
      <PushToggle />
      <div className="card mb-4 p-4 text-sm text-white/70">
        <p className="mb-1 font-semibold text-white">📲 Op je beginscherm zetten</p>
        <p><b>iPhone:</b> open de link in Safari → deelknop → “Zet op beginscherm”.</p>
        <p><b>Android:</b> open in Chrome → menu (⋮) → “App installeren” / “Toevoegen aan startscherm”.</p>
      </div>
      <div className="flex gap-2">
        <button className="btn-ghost flex-1" onClick={share}><Share2 size={16} /> Deel de app</button>
        <button className="btn-ghost flex-1" onClick={logout}><LogOut size={16} /> Uitloggen</button>
      </div>
    </div>
  )
}
