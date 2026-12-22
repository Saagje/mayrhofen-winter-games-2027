import { useState } from 'react'
import { Phone, MapPin, Share2 } from 'lucide-react'
import { toast } from './ui'

// Bron: oesterreich.gv.at (officiële Oostenrijkse overheidssite), notrufnummern.
const NUMBERS = [
  { n: '112', label: 'Europees alarmnummer', main: true },
  { n: '140', label: 'Bergredding' },
  { n: '144', label: 'Ambulance' },
  { n: '133', label: 'Politie' },
]

type Pos = { lat: number; lon: number; acc: number }

export function EmergencyCard() {
  const [pos, setPos] = useState<Pos | null>(null)
  const [busy, setBusy] = useState(false)

  function locate() {
    if (!navigator.geolocation) return toast('Locatie wordt niet ondersteund op dit toestel', 'err')
    setBusy(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy) })
        setBusy(false)
      },
      () => {
        setBusy(false)
        toast('Locatie niet gevonden. Sta locatie toe voor deze app.', 'err')
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }

  const coords = pos ? `${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}` : ''
  async function share() {
    if (!pos) return
    const text = `Mijn locatie: ${coords} (±${pos.acc} m)\nhttps://maps.google.com/?q=${pos.lat},${pos.lon}`
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        toast('Locatie gekopieerd')
      }
    } catch {
      /* geannuleerd */
    }
  }

  return (
    <div className="card mb-4 overflow-hidden ring-2 ring-red-500/60">
      <div className="bg-red-600/90 px-4 py-3">
        <p className="h-display text-xl">🚨 Noodgeval</p>
        <p className="text-xs text-white/85">Gratis te bellen vanaf elke telefoon. 112 werkt ook met een vergrendelde telefoon.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 p-3">
        {NUMBERS.map((x) => (
          <a key={x.n} href={`tel:${x.n}`} className={`flex items-center gap-2 rounded-2xl px-3 py-3 active:scale-95 ${x.main ? 'col-span-2 bg-red-600 text-white' : 'bg-white/10'}`}>
            <Phone size={x.main ? 22 : 18} />
            <span className={`h-display ${x.main ? 'text-3xl' : 'text-2xl'}`}>{x.n}</span>
            <span className="text-xs leading-tight opacity-80">{x.label}</span>
          </a>
        ))}
      </div>
      <div className="border-t border-white/10 p-3">
        {!pos ? (
          <button className="btn-ghost w-full" onClick={locate} disabled={busy}>
            <MapPin size={18} /> {busy ? 'Locatie zoeken…' : 'Toon mijn locatie (om door te geven)'}
          </button>
        ) : (
          <div className="text-center">
            <p className="text-xs text-white/60">Jouw locatie (±{pos.acc} m)</p>
            <p className="h-display my-1 select-all text-2xl tracking-wide">{coords}</p>
            <div className="mt-2 flex gap-2">
              <button className="btn-ghost btn-sm flex-1" onClick={locate}>Vernieuwen</button>
              <button className="btn-primary btn-sm flex-1" onClick={share}><Share2 size={14} /> Delen</button>
            </div>
          </div>
        )}
        <p className="mt-2 text-[11px] text-white/45">Zeg bij het bellen: wat er is gebeurd, waar je bent (piste-nummer of deze coördinaten), hoeveel gewonden, en blijf bereikbaar.</p>
      </div>
    </div>
  )
}
