import { supabase } from './supabase'

// Cache van tijdelijke links naar privéfoto's (1 uur geldig, na 50 min vernieuwen).
const cache = new Map<string, { url: string; exp: number }>()
const TTL = 3600

export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  const now = Date.now()
  const need = [...new Set(paths)].filter((p) => !cache.has(p) || cache.get(p)!.exp < now)
  for (let i = 0; i < need.length; i += 100) {
    const batch = need.slice(i, i + 100)
    const { data } = await supabase.storage.from('photos').createSignedUrls(batch, TTL)
    data?.forEach((d) => {
      if (d.signedUrl && d.path) cache.set(d.path, { url: d.signedUrl, exp: now + (TTL - 600) * 1000 })
    })
  }
  const out: Record<string, string> = {}
  for (const p of paths) if (cache.has(p)) out[p] = cache.get(p)!.url
  return out
}
