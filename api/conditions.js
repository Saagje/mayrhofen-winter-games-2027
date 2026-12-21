// Haalt live condities op voor Mayrhofen: liften en pistes (Intermaps, dezelfde bron als de
// officiële skikaart) en het lawinebulletin van Tirol (avalanche.report). Gecachet via Vercel.
const LIFTS_URL = 'https://zillertal.intermaps.com/mayrhofen/data?lang=de'
const REGIONS = { 'AT-07-16': 'Tuxer Alpen Oost (Penken, Horberg, Rastkogel)', 'AT-07-23-01': 'Zillertaler Alpen Noordwest (Ahorn)' }
const LEVEL = { low: 1, moderate: 2, considerable: 3, high: 4, very_high: 5 }

const viennaDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(d)

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'WinterGamesApp/1.0', Accept: 'application/json' } })
  if (!r.ok) throw new Error(`${url} → ${r.status}`)
  return r.json()
}

async function lifts() {
  const d = await getJson(LIFTS_URL)
  const map = (x) => ({ name: x.popup?.title ?? x.title, status: x.status, kind: x.subtitle ?? '', difficulty: x.popup?.difficulty ?? null })
  const L = (d.lifts ?? []).map(map).filter((x) => x.name)
  const S = (d.slopes ?? []).map(map).filter((x) => x.name)
  return {
    updated: d.lastUpdate ?? null,
    lifts: L,
    slopes: S,
    liftsOpen: L.filter((x) => x.status === 'open').length,
    slopesOpen: S.filter((x) => x.status === 'open').length,
  }
}

async function avalanche() {
  const now = new Date()
  // Het bulletin voor morgen verschijnt rond 17:00; probeer morgen, vandaag en gisteren.
  for (const off of [1, 0, -1]) {
    const day = viennaDate(new Date(now.getTime() + off * 864e5))
    let data
    try {
      data = await getJson(`https://static.avalanche.report/eaws_bulletins/${day}/${day}-AT-07.json`)
    } catch {
      continue
    }
    const out = []
    for (const [id, label] of Object.entries(REGIONS)) {
      const b = (data.bulletins ?? []).find((x) => (x.regions ?? []).some((r) => r.regionID === id || r.regionID.startsWith(id + '-')))
      if (!b) continue
      const start = b.validTime?.startTime ? new Date(b.validTime.startTime) : null
      if (off === 1 && start && start > now) continue // nog niet geldig
      const ratings = (b.dangerRatings ?? []).map((r) => ({ level: LEVEL[r.mainValue] ?? 0, value: r.mainValue, above: r.elevation?.lowerBound ?? null, below: r.elevation?.upperBound ?? null }))
      out.push({
        region: label,
        level: Math.max(0, ...ratings.map((r) => r.level)),
        ratings,
        problems: (b.avalancheProblems ?? []).map((p) => p.problemType),
        highlights: b.avalancheActivity?.highlights ?? null,
        validFrom: b.validTime?.startTime ?? null,
        validTo: b.validTime?.endTime ?? null,
      })
    }
    if (out.length) return { day, regions: out }
  }
  return null
}

export default async function handler(req, res) {
  const [l, a] = await Promise.allSettled([lifts(), avalanche()])
  res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600')
  res.status(200).json({
    lifts: l.status === 'fulfilled' ? l.value : null,
    avalanche: a.status === 'fulfilled' ? a.value : null,
    fetchedAt: new Date().toISOString(),
  })
}
