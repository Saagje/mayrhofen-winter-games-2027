/** Leest een GPX-bestand (Slopes, Ski Tracks, Strava-export, Garmin…) en berekent skistatistieken. */
export type GpxStats = { day: string | null; km: number; vertical: number; runs: number; lifts: number; minutes: number; maxSpeed: number | null }

type Pt = { lat: number; lon: number; ele: number; t: number | null }

const R = 6371000
function dist(a: Pt, b: Pt) {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLon = ((b.lon - a.lon) * Math.PI) / 180
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

export function parseGpx(xml: string): Pt[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('Dit is geen geldig GPX-bestand.')
  const nodes = Array.from(doc.getElementsByTagName('trkpt'))
  const pts: Pt[] = []
  for (const n of nodes) {
    const ele = n.getElementsByTagName('ele')[0]?.textContent
    const time = n.getElementsByTagName('time')[0]?.textContent
    const lat = Number(n.getAttribute('lat'))
    const lon = Number(n.getAttribute('lon'))
    if (ele == null || Number.isNaN(lat) || Number.isNaN(lon)) continue
    pts.push({ lat, lon, ele: Number(ele), t: time ? Date.parse(time) : null })
  }
  if (pts.length < 10) throw new Error('Het bestand bevat te weinig GPS-punten met hoogte.')
  return pts
}

export function analyzeGpx(pts: Pt[], threshold = 30): GpxStats {
  // Hoogte gladstrijken tegen GPS-ruis
  const w = 3
  const ele = pts.map((_, i) => {
    let s = 0, c = 0
    for (let j = Math.max(0, i - w); j <= Math.min(pts.length - 1, i + w); j++) { s += pts[j].ele; c++ }
    return s / c
  })
  // Keerpunten (zigzag) met drempel
  const turns: number[] = [0]
  let dir = 0
  let cand = 0
  for (let i = 1; i < ele.length; i++) {
    if (dir === 0) {
      if (ele[i] - ele[0] >= threshold) { dir = 1; cand = i }
      else if (ele[0] - ele[i] >= threshold) { dir = -1; cand = i }
    } else if (dir === 1) {
      if (ele[i] > ele[cand]) cand = i
      else if (ele[cand] - ele[i] >= threshold) { turns.push(cand); dir = -1; cand = i }
    } else {
      if (ele[i] < ele[cand]) cand = i
      else if (ele[i] - ele[cand] >= threshold) { turns.push(cand); dir = 1; cand = i }
    }
  }
  if (cand !== 0 && cand !== ele.length - 1) turns.push(cand)
  turns.push(ele.length - 1)

  let km = 0, vertical = 0, runs = 0, lifts = 0, maxSpeed = 0
  for (let k = 0; k < turns.length - 1; k++) {
    const a = turns[k], b = turns[k + 1]
    const delta = ele[b] - ele[a]
    if (delta <= -threshold) {
      runs++
      vertical += -delta
      for (let i = a; i < b; i++) {
        const d = dist(pts[i], pts[i + 1])
        km += d
        const t0 = pts[i].t, t1 = pts[i + 1].t
        if (t0 && t1 && t1 - t0 >= 2000) {
          const v = (d / ((t1 - t0) / 1000)) * 3.6
          if (v < 140) maxSpeed = Math.max(maxSpeed, v)
        }
      }
    } else if (delta >= threshold) lifts++
  }
  const t0 = pts.find((p) => p.t)?.t ?? null
  const t1 = [...pts].reverse().find((p) => p.t)?.t ?? null
  const day = t0 ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(new Date(t0)) : null
  return {
    day,
    km: Math.round(km / 100) / 10,
    vertical: Math.round(vertical),
    runs,
    lifts,
    minutes: t0 && t1 ? Math.round((t1 - t0) / 60000) : 0,
    maxSpeed: maxSpeed ? Math.round(maxSpeed * 10) / 10 : null,
  }
}
