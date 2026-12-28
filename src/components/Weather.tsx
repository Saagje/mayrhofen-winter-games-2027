import { useEffect, useState } from 'react'
import { formatDay } from '../lib/time'
import { useApp } from '../lib/app'
import { supabase, errMsg } from '../lib/supabase'
import { toast } from './ui'

// Mayrhofen (630 m), weerdata van Open-Meteo (gratis, geen sleutel nodig).
const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=47.1667&longitude=11.8667&elevation=630' +
  '&current=temperature_2m,apparent_temperature,weather_code' +
  '&daily=temperature_2m_max,temperature_2m_min,weather_code,snowfall_sum&timezone=Europe%2FVienna&forecast_days=14'
// Bergtop: Penken/Ahorn liggen rond 2000 m; Open-Meteo rekent de temperatuur om naar die hoogte.
const TOP_M = 2000
const URL_TOP =
  'https://api.open-meteo.com/v1/forecast?latitude=47.1667&longitude=11.8667&elevation=' + TOP_M +
  '&current=temperature_2m,snow_depth&hourly=snowfall&forecast_hours=24&daily=temperature_2m_max,temperature_2m_min,snowfall_sum&timezone=Europe%2FVienna&forecast_days=14'
const CACHE = 'mwg-weer14sneeuw2'

type Top = { current: { temperature_2m: number; snow_depth?: number }; hourly?: { snowfall: number[] }; daily: { temperature_2m_max: number[]; temperature_2m_min: number[]; snowfall_sum?: number[] } }
type W = {
  top?: Top
  current: { temperature_2m: number; apparent_temperature: number; weather_code: number; time: string }
  daily: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[]; snowfall_sum: number[] }
}

function icon(code: number): [string, string] {
  if (code === 0) return ['☀️', 'Zonnig']
  if (code <= 2) return ['🌤️', 'Licht bewolkt']
  if (code === 3) return ['☁️', 'Bewolkt']
  if (code <= 48) return ['🌫️', 'Mist']
  if (code <= 57) return ['🌦️', 'Motregen']
  if (code <= 67) return ['🌧️', 'Regen']
  if (code <= 77) return ['🌨️', 'Sneeuw']
  if (code <= 82) return ['🌧️', 'Buien']
  if (code <= 86) return ['❄️', 'Sneeuwbuien']
  return ['⛈️', 'Onweer']
}
const t = (n: number) => `${Math.round(n)}°`

export function Weather() {
  const [w, setW] = useState<W | null>(() => {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE) ?? 'null')
      return c?.data ?? null
    } catch {
      return null
    }
  })
  useEffect(() => {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE) ?? 'null')
      if (c && Date.now() - c.at < 20 * 60_000) return
    } catch {
      /* negeren */
    }
    const get = (u: string) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject()))
    Promise.all([get(URL), get(URL_TOP).catch(() => undefined)])
      .then(([dal, top]: [W, Top | undefined]) => {
        const data: W = { ...dal, top }
        setW(data)
        localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), data }))
      })
      .catch(() => {})
  }, [])
  const { settings, me } = useApp()
  const isAdmin = !!me?.is_admin
  const [editing, setEditing] = useState(false)
  const [mt, setMt] = useState('')
  const [vl, setVl] = useState('')
  const [src, setSrc] = useState('Bergfex')
  const rep = settings?.snow_reported_at ? new Date(settings.snow_reported_at) : null
  const official = settings?.snow_mountain_cm != null && rep && Date.now() - rep.getTime() < 24 * 3600_000
  const [station, setStation] = useState<{ station: string; altitude: number | null; hs: number; change24: number | null; measuredAt: string } | null>(null)
  useEffect(() => {
    fetch('/api/snow').then((r) => (r.ok ? r.json() : null)).then((d) => d?.hs != null && setStation(d)).catch(() => {})
  }, [])
  const stationOk = station && Date.now() - new Date(station.measuredAt).getTime() < 48 * 3600_000
  const stationLabel = station ? new Date(station.measuredAt).toLocaleString('nl-NL', { timeZone: 'Europe/Vienna', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
  const reportedLabel = rep ? rep.toLocaleString('nl-NL', { timeZone: 'Europe/Vienna', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
  async function saveSnow() {
    const m = parseInt(mt, 10), v = parseInt(vl || '0', 10)
    if (!(m >= 0 && m <= 1000) || !(v >= 0 && v <= 1000)) return toast('Vul geldige centimeters in', 'err')
    const r = await supabase.from('settings').update({ snow_mountain_cm: m, snow_valley_cm: v, snow_reported_at: new Date().toISOString(), snow_source: src.trim() || null }).eq('id', 1)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Sneeuwhoogte bijgewerkt ❄️')
    setEditing(false)
  }
  if (!w) return null
  const [emoji, label] = icon(w.current.weather_code)
  return (
    <div className="card mb-5 p-4">
      <div className="flex items-center gap-3">
        <span className="text-5xl">{emoji}</span>
        <div className="flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-ice-300">Nu in Mayrhofen</p>
          <p className="h-display text-4xl">{t(w.current.temperature_2m)}</p>
          <p className="text-xs text-white/60">{label} · voelt als {t(w.current.apparent_temperature)}</p>
        </div>
        {w.top && (
          <div className="rounded-2xl bg-white/5 px-3 py-2 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wider text-ice-300">Top {TOP_M} m</p>
            <p className="h-display text-2xl">{t(w.top.current.temperature_2m)}</p>
          </div>
        )}
      </div>
      {w.top && w.top.current.snow_depth != null && (() => {
        const depth = Math.round(w.top.current.snow_depth * 100)
        const next = Math.round((w.top.hourly?.snowfall ?? []).slice(0, 24).reduce((a, b) => a + (b || 0), 0))
        return (
          <div className="mt-3 grid grid-cols-2 gap-2 text-center">
            {official ? (
              <button className="rounded-2xl bg-ice-400/10 px-3 py-2" onClick={() => isAdmin && setEditing(true)}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-ice-300">❄️ Sneeuw berg / dal</p>
                <p className="h-display text-2xl">{settings!.snow_mountain_cm} / {settings!.snow_valley_cm ?? 0} cm</p>
                <p className="text-[10px] text-white/45">{settings!.snow_source || 'Skigebied'} · {reportedLabel}</p>
              </button>
            ) : stationOk ? (
              <button className="rounded-2xl bg-ice-400/10 px-3 py-2" onClick={() => isAdmin && setEditing(true)}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-ice-300">❄️ Sneeuw berg (gemeten)</p>
                <p className="h-display text-2xl">{station!.hs} cm</p>
                <p className="text-[10px] text-white/45">{station!.station}{station!.altitude ? ` ${Math.round(station!.altitude)} m` : ''} · {stationLabel}</p>
              </button>
            ) : (
              <button className="rounded-2xl bg-ice-400/10 px-3 py-2" onClick={() => isAdmin && setEditing(true)}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-ice-300">❄️ Schatting berg</p>
                <p className="h-display text-2xl">{depth} cm</p>
                <p className="text-[10px] text-white/45">weermodel, geen meting</p>
              </button>
            )}
            <div className="rounded-2xl bg-ice-400/10 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ice-300">🌨️ Komende 24 uur</p>
              <p className="h-display text-2xl">{next > 0 ? `+${next} cm` : 'Droog'}</p>
            </div>
          </div>
        )
      })()}
      {isAdmin && !editing && <button className="mt-1 w-full text-center text-[11px] text-orange-400" onClick={() => setEditing(true)}>Sneeuwhoogte zelf invullen (gaat 24 uur voor)</button>}
      {editing && (
        <div className="mt-2 space-y-2 rounded-2xl bg-white/5 p-3 text-sm">
          <p className="text-xs text-white/60">Neem berg en dal over uit het sneeuwbericht van het skigebied (bijv. Bergfex). Gaat 24 uur voor op de automatische meting.</p>
          <div className="grid grid-cols-3 gap-2">
            <input className="input" inputMode="numeric" placeholder="Berg cm" value={mt} onChange={(e) => setMt(e.target.value)} />
            <input className="input" inputMode="numeric" placeholder="Dal cm" value={vl} onChange={(e) => setVl(e.target.value)} />
            <input className="input" placeholder="Bron" value={src} onChange={(e) => setSrc(e.target.value)} />
          </div>
          <div className="flex gap-2"><button className="btn-primary flex-1" onClick={saveSnow}>Opslaan</button><button className="btn bg-white/10" onClick={() => setEditing(false)}>Annuleren</button></div>
        </div>
      )}
      <div className="no-scrollbar -mx-4 mt-3 flex snap-x snap-mandatory gap-1 overflow-x-auto px-4 text-center">
        {w.daily.time.map((d, i) => (
          <div key={d} className="w-[calc((100%-1rem)/5)] shrink-0 snap-start rounded-xl bg-white/5 py-2">
            <p className="text-[10px] text-white/50">{i === 0 ? 'Vandaag' : formatDay(d).split(' ')[0]}</p>
            <p className="text-[10px] text-white/35">{Number(d.slice(8))}/{Number(d.slice(5, 7))}</p>
            <p className="text-xl">{icon(w.daily.weather_code[i])[0]}</p>
            <p className="text-xs font-semibold">{t(w.daily.temperature_2m_max[i])}</p>
            <p className="text-[11px] text-white/50">{t(w.daily.temperature_2m_min[i])}</p>
            {w.top && <p className="mt-1 border-t border-white/10 pt-1 text-[10px] text-ice-200">⛰️ {t(w.top.daily.temperature_2m_max[i])} / {t(w.top.daily.temperature_2m_min[i])}</p>}
            {(() => {
              // Sneeuw op de berg (2000 m); in het dal valt het vaak als regen.
              const cm = Math.round(w.top?.daily.snowfall_sum?.[i] ?? w.daily.snowfall_sum[i] ?? 0)
              return cm > 0 ? <p className="text-[10px] font-semibold text-ice-200">❄️ {cm} cm</p> : <p className="text-[10px] text-white/25">–</p>
            })()}
          </div>
        ))}
      </div>
      <p className="mt-2 text-center text-[10px] text-white/40">Icoon en bovenste temperaturen: dal (630 m) · ⛰️ en ❄️: berg ({TOP_M} m) · sneeuwhoogte: meetstation Lawinenwarndienst Tirol (CC BY 4.0) · sneeuwval is een schatting van het weermodel · swipe voor 14 dagen →</p>
    </div>
  )
}
