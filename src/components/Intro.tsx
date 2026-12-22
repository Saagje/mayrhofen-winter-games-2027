import { useEffect, useState } from 'react'
import { useApp } from '../lib/app'

const KEY = 'mwg-intro-gezien-v1'
const EVENT = 'mwg-open-intro'

/** Uitleg opnieuw tonen (bijvoorbeeld vanuit het Meer-menu). */
export function openIntro() {
  window.dispatchEvent(new Event(EVENT))
}

/** Drie schermen met uitleg, eenmalig bij de eerste keer openen na inloggen. */
export function Intro() {
  const { me, settings } = useApp()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (me && !localStorage.getItem(KEY)) setOpen(true)
  }, [me])
  useEffect(() => {
    const h = () => { setStep(0); setOpen(true) }
    window.addEventListener(EVENT, h)
    return () => window.removeEventListener(EVENT, h)
  }, [])

  if (!open) return null
  const voteOpen = settings?.vote_open_time?.slice(0, 5) ?? '17:00'
  const voteClose = settings?.vote_close_time?.slice(0, 5) ?? '20:30'
  const slides = [
    {
      emoji: '🏆',
      title: 'Punten verdienen',
      lines: [
        `Iedereen start met ${settings?.start_points ?? 50} punten.`,
        '🗳️ Stemrondes: top 3 per categorie krijgt 5, 3 of 1 punt.',
        '⚔️ Duels: de winnaar pakt 5 punten af van de verliezer.',
        '🔮 Voorspellingen, 🎱 bingo en ⛷️ je kilometers leveren ook punten op.',
        'Op de finaleavond wordt de winnaar van de week gekroond.',
      ],
    },
    {
      emoji: '⚔️',
      title: 'Duels',
      lines: [
        'Elke ochtend loot de app een duel van de dag: jij tegen iemand anders, met een opdracht erbij.',
        'Je kunt ook zelf iemand uitdagen. De app loot dan wat jullie gaan doen.',
        'Verloren? Tik op "Ik heb verloren". De winnaar krijgt 5 punten en jij draait automatisch aan het Challenge rad 🎡.',
      ],
    },
    {
      emoji: '📅',
      title: 'Elke dag',
      lines: [
        '☀️ 08:00: de duels van de dag worden geloot.',
        '⛷️ Overdag: vul je kilometers in, maak foto\'s en streep je bingokaart af.',
        `🗳️ ${voteOpen}: de stemronde gaat open. Stem anoniem op wie het verdient.`,
        `🏅 ${voteClose}: uitslag! De winnaars dragen de wisselmedailles.`,
      ],
    },
  ]
  const s = slides[step]
  const last = step === slides.length - 1
  function close() {
    localStorage.setItem(KEY, '1')
    setOpen(false)
  }

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-navy-900/95 px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+1.5rem)] backdrop-blur" role="dialog" aria-label="Uitleg">
      <div className="flex justify-end">
        <button className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold" onClick={close}>Overslaan</button>
      </div>
      <div key={step} className="animate-pop flex flex-1 flex-col justify-center">
        <p className="text-6xl">{s.emoji}</p>
        <h2 className="h-display mt-4 text-4xl">{s.title}</h2>
        <ul className="mt-5 space-y-3 text-[15px] leading-snug text-white/85">
          {s.lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </div>
      <div className="mb-4 flex justify-center gap-1.5">
        {slides.map((_, i) => <span key={i} className={`h-2 rounded-full transition-all ${i === step ? 'w-8 bg-orange-500' : 'w-2 bg-white/30'}`} />)}
      </div>
      <div className="flex gap-3">
        {step > 0 && <button className="btn-ghost flex-1" onClick={() => setStep(step - 1)}>Terug</button>}
        <button className="btn-primary flex-1" onClick={() => (last ? close() : setStep(step + 1))}>{last ? 'Aan de slag! 🎿' : 'Volgende'}</button>
      </div>
    </div>
  )
}
