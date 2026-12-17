import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && key)

// De anon/publishable key is bedoeld om in de browser te staan; alle beveiliging zit in RLS.
export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mwg2027-auth' },
  realtime: { params: { eventsPerSecond: 10 } },
})

export function avatarUrl(path?: string | null) {
  if (!path) return null
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
}

export function errMsg(e: unknown): string {
  if (!e) return 'Onbekende fout'
  if (typeof e === 'string') return e
  const m = (e as { message?: string }).message
  return m || 'Er ging iets mis'
}

/** Roept een RPC aan en gooit een nette fout bij problemen. */
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  const r = data as { ok?: boolean; error?: string } | null
  if (r && typeof r === 'object' && 'ok' in r && r.ok === false) throw new Error(r.error || 'Mislukt')
  return data as T
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function q<T = any>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(error.message)
  return data as T
}
