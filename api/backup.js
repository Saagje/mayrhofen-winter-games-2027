// Nachtelijke back-up (Vercel Cron, 04:00 Oostenrijkse tijd). Haalt alle tabellen op en zet ze
// als gzip-JSON in de privé-opslagmap "backups" (30 dagen bewaard). Houdt tegelijk de database
// wakker: een gratis Supabase-project pauzeert na een week zonder gebruik.
import { gzipSync } from 'node:zlib'

const URL = process.env.VITE_SUPABASE_URL
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const KEEP_DAYS = 30
const h = (extra = {}) => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, ...extra })

async function tables() {
  const r = await fetch(`${URL}/rest/v1/`, { headers: h({ Accept: 'application/openapi+json' }) })
  if (!r.ok) throw new Error(`tabellenlijst: ${r.status}`)
  const spec = await r.json()
  return Object.keys(spec.definitions ?? {}).filter((t) => t !== 'points_ledger')
}

async function dump(table) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${URL}/rest/v1/${table}?select=*`, { headers: h({ Range: `${from}-${from + 999}`, 'Range-Unit': 'items' }) })
    if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`)
    const batch = await r.json()
    rows.push(...batch)
    if (batch.length < 1000) break
  }
  return rows
}

export default async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'niet toegestaan' })
  if (!URL || !KEY) return res.status(500).json({ error: 'configuratie ontbreekt' })
  try {
    const out = { made_at: new Date().toISOString(), tables: {} }
    for (const t of await tables()) out.tables[t] = await dump(t)
    const day = new Date().toISOString().slice(0, 10)
    const body = gzipSync(Buffer.from(JSON.stringify(out)))
    const up = await fetch(`${URL}/storage/v1/object/backups/${day}.json.gz`, {
      method: 'POST',
      headers: h({ 'Content-Type': 'application/gzip', 'x-upsert': 'true' }),
      body,
    })
    if (!up.ok) throw new Error(`upload: ${up.status} ${await up.text()}`)
    // Oude back-ups opruimen
    const list = await fetch(`${URL}/storage/v1/object/list/backups`, { method: 'POST', headers: h({ 'Content-Type': 'application/json' }), body: JSON.stringify({ prefix: '', limit: 1000 }) })
    const files = list.ok ? await list.json() : []
    const cutoff = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString().slice(0, 10)
    const old = files.map((f) => f.name).filter((n) => n.slice(0, 10) < cutoff)
    if (old.length) await fetch(`${URL}/storage/v1/object/backups`, { method: 'DELETE', headers: h({ 'Content-Type': 'application/json' }), body: JSON.stringify({ prefixes: old }) })
    res.status(200).json({ ok: true, file: `${day}.json.gz`, bytes: body.length, tables: Object.keys(out.tables).length, removed: old.length })
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e.message ?? e) })
  }
}
