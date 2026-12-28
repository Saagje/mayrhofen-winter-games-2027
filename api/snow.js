// Gemeten sneeuwhoogte van het weerstation Lämmerbichlalm (2020 m, in het skigebied Mayrhofen,
// bij de Rastkogel). Bron: Lawinenwarndienst Tirol, open data (CC BY 4.0).
const URL = 'https://wiski.tirol.gv.at/lawine/produkte/ogd.geojson'
const STATIONS = ['TLAE2'] // Lämmerbichlalm

export default async function handler(req, res) {
  try {
    const r = await fetch(URL, { headers: { 'User-Agent': 'WinterGamesApp/1.0' } })
    if (!r.ok) throw new Error(String(r.status))
    const d = await r.json()
    const f = (d.features ?? []).find((x) => STATIONS.includes(x.properties?.['LWD-Nummer']) && x.properties?.HS != null)
    if (!f) throw new Error('station niet gevonden')
    const p = f.properties
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=7200')
    res.status(200).json({
      station: p.name,
      altitude: f.geometry?.coordinates?.[2] ?? null,
      hs: Math.round(p.HS),
      change24: p.HSD24 != null ? Math.round(p.HSD24) : null,
      measuredAt: p.date,
      source: 'Lawinenwarndienst Tirol',
    })
  } catch (e) {
    res.setHeader('Cache-Control', 'public, s-maxage=300')
    res.status(502).json({ error: String(e.message ?? e) })
  }
}
