import { supabase } from './supabase'
import { uploadPhoto } from './uploadPhoto'

/**
 * Werken zonder bereik. Lukt versturen niet door het netwerk, dan bewaart de app het
 * (gegevens in localStorage, foto's in IndexedDB) en verstuurt het vanzelf zodra er weer bereik is.
 * Elke actie heeft een eigen id, zodat dubbel versturen nooit dubbel telt.
 */
type Job =
  | { id: string; type: 'insert'; table: string; row: Record<string, unknown>; at: number }
  | { id: string; type: 'upsert'; table: string; row: Record<string, unknown>; onConflict: string; at: number }
  | { id: string; type: 'photo'; meId: string; day: string; album: string | null; caption: string | null; at: number }

const KEY = 'mwg-outbox'
const EVENT = 'mwg-outbox'
const load = (): Job[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {
    return []
  }
}
const save = (jobs: Job[]) => {
  localStorage.setItem(KEY, JSON.stringify(jobs))
  window.dispatchEvent(new CustomEvent(EVENT, { detail: jobs.length }))
}
export const pendingCount = () => load().length
export const onOutboxChange = (fn: (n: number) => void) => {
  const h = (e: Event) => fn((e as CustomEvent).detail as number)
  window.addEventListener(EVENT, h)
  return () => window.removeEventListener(EVENT, h)
}

export function isNetworkError(e: unknown) {
  const m = String((e as { message?: string })?.message ?? e ?? '')
  return !navigator.onLine || /Failed to fetch|NetworkError|Load failed|network|fetch failed|timed? ?out|ERR_INTERNET|Network request failed/i.test(m)
}

// --- Foto's in IndexedDB ---------------------------------------------------
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('mwg-outbox', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('files')
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db()
  return new Promise((res, rej) => {
    const req = fn(d.transaction('files', mode).objectStore('files'))
    req.onsuccess = () => res(req.result)
    req.onerror = () => rej(req.error)
  })
}

// --- Versturen of bewaren ---------------------------------------------------
async function run(job: Job): Promise<void> {
  if (job.type === 'insert') {
    const { error } = await supabase.from(job.table).insert(job.row)
    if (error && error.code !== '23505') throw error // 23505 = al verstuurd
  } else if (job.type === 'upsert') {
    const { error } = await supabase.from(job.table).upsert(job.row, { onConflict: job.onConflict })
    if (error) throw error
  } else {
    const blob = await idb<Blob | undefined>('readonly', (s) => s.get(job.id))
    if (!blob) return
    await uploadPhoto(new File([blob], 'foto.jpg', { type: blob.type || 'image/jpeg' }), job.meId, job.day, job.caption, job.album)
    await idb('readwrite', (s) => s.delete(job.id))
  }
}

/** Probeer direct; bij geen bereik bewaren. Geeft 'sent' of 'queued' terug, of gooit een echte fout. */
type DataJob =
  | { type: 'insert'; table: string; row: Record<string, unknown> }
  | { type: 'upsert'; table: string; row: Record<string, unknown>; onConflict: string }
export async function sendOrQueue(job: DataJob): Promise<'sent' | 'queued'> {
  const full = { ...job, id: crypto.randomUUID(), at: Date.now() } as Job
  if (navigator.onLine) {
    try {
      await run(full)
      return 'sent'
    } catch (e) {
      if (!isNetworkError(e)) throw e
    }
  }
  save([...load(), full])
  return 'queued'
}

export async function queuePhoto(file: File, meId: string, day: string, album: string | null, caption: string | null = null) {
  if (navigator.onLine) {
    try {
      await uploadPhoto(file, meId, day, caption, album)
      return 'sent' as const
    } catch (e) {
      if (!isNetworkError(e)) throw e
    }
  }
  const id = crypto.randomUUID()
  await idb('readwrite', (s) => s.put(file, id))
  save([...load(), { id, type: 'photo', meId, day, album, caption, at: Date.now() }])
  return 'queued' as const
}

let flushing = false
export async function flushOutbox(onDone?: (sent: number, failed: string[]) => void) {
  if (flushing || !navigator.onLine) return
  const jobs = load()
  if (!jobs.length) return
  flushing = true
  let sent = 0
  const failed: string[] = []
  const rest: Job[] = []
  for (let i = 0; i < jobs.length; i++) {
    try {
      await run(jobs[i])
      sent++
    } catch (e) {
      if (isNetworkError(e)) {
        rest.push(...jobs.slice(i))
        break
      }
      failed.push(String((e as { message?: string })?.message ?? e))
      if (jobs[i].type === 'photo') await idb('readwrite', (s) => s.delete(jobs[i].id)).catch(() => {})
    }
  }
  save(rest)
  flushing = false
  onDone?.(sent, failed)
}

export function startOutbox(onDone: (sent: number, failed: string[]) => void) {
  const go = () => void flushOutbox(onDone)
  window.addEventListener('online', go)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && go())
  setInterval(go, 30_000)
  setTimeout(go, 3000)
}
