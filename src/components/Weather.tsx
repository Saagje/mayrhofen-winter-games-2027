import { useEffect, useState } from 'react'
import { formatDay } from '../lib/time'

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
            <div className="rounded-2xl bg-ice-400/10 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ice-300">❄️ Sneeuw op de berg</p>
              <p className="h-display text-2xl">{depth} cm</p>
            </div>
            <div className="rounded-2xl bg-ice-400/10 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ice-300">🌨️ Komende 24 uur</p>
              <p className="h-display text-2xl">{next > 0 ? `+${next} cm` : 'Droog'}</p>
            </div>
          </div>
        )
      })()}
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
      <p className="mt-2 text-center text-[10px] text-white/40">Icoon en bovenste temperaturen: dal (630 m) · ⛰️ en ❄️: berg ({TOP_M} m) · sneeuw is een schatting van het weermodel · swipe voor 14 dagen →</p>
    </div>
  )
}
