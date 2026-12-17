export const TZ = 'Europe/Vienna'

/** Datum (YYYY-MM-DD) in Oostenrijkse tijd. */
export function viennaDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

export function addDays(day: string, n: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function tripDays(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end && out.length < 31; d = addDays(d, 1)) out.push(d)
  return out
}

/** Vakantiedag 1..n, of null buiten de vakantie. */
export function tripDayNumber(day: string, start: string, end: string): number | null {
  if (day < start || day > end) return null
  return tripDays(start, day).length
}

/** Start van een dag in Wenen als Date (januari = CET, UTC+1; we rekenen het juiste offset uit). */
export function viennaMidnight(day: string): Date {
  const guess = new Date(day + 'T00:00:00Z')
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(guess)
  const offsetH = Number(parts) // uren vóór op UTC
  return new Date(guess.getTime() - offsetH * 3600_000)
}

const dayFmt = new Intl.DateTimeFormat('nl-NL', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
export function formatDay(day: string): string {
  return dayFmt.format(new Date(day + 'T12:00:00Z'))
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export function timeAgo(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'zojuist'
  if (s < 3600) return `${Math.floor(s / 60)} min geleden`
  if (s < 86400) return `${Math.floor(s / 3600)} uur geleden`
  const d = Math.floor(s / 86400)
  return d === 1 ? 'gisteren' : `${d} dagen geleden`
}

/** Voor <input type="datetime-local">: ISO → lokale Weense tijd en terug. */
export function isoToViennaInput(iso: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso))
  const g = (t: string) => p.find((x) => x.type === t)?.value
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`
}
export function viennaInputToIso(v: string): string {
  const [day, hm] = v.split('T')
  const mid = viennaMidnight(day)
  const [h, m] = hm.split(':').map(Number)
  return new Date(mid.getTime() + (h * 60 + m) * 60_000).toISOString()
}

export function minutesToText(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? `${h}u ${String(m).padStart(2, '0')}m` : `${m}m`
}
