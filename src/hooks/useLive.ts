import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

let channelSeq = 0

/**
 * Haalt gegevens op en houdt ze realtime bij: bij elke wijziging in één van de
 * opgegeven tabellen (of als de app weer zichtbaar wordt) wordt opnieuw geladen.
 */
export function useLive<T>(tables: string[], fetcher: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fetchRef = useRef(fetcher)
  fetchRef.current = fetcher
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(async () => {
    try {
      const d = await fetchRef.current()
      setData(d)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  const reload = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(load, 250)
  }, [load])

  useEffect(() => {
    load()
    const ch = supabase.channel(`live-${tables.join('-')}-${++channelSeq}`)
    for (const t of tables) ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, reload)
    ch.subscribe()
    const onVis = () => document.visibilityState === 'visible' && reload()
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('online', reload)
    return () => {
      window.clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('online', reload)
      supabase.removeChannel(ch)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { data, error, reload: load, loading: data === null && !error }
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(t)
  }, [intervalMs])
  return now
}
