import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, q } from './supabase'
import type { LedgerRow, Participant, Settings } from './types'
import { useLive, useNow } from '../hooks/useLive'
import { tripDayNumber, tripDays, viennaDate } from './time'
import { disablePush, resyncPush } from './push'

type AppState = {
  session: Session | null
  meId: string | null
  me: Participant | null
  participants: Participant[]
  byId: Map<string, Participant>
  settings: Settings | null
  ledger: LedgerRow[]
  today: string
  days: string[]
  dayNumber: number | null
  ready: boolean
  loadError: string | null
  refreshMe: () => Promise<void>
  logout: () => Promise<void>
}

const Ctx = createContext<AppState | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [meId, setMeId] = useState<string | null>(null)
  const [authReady, setAuthReady] = useState(false)

  const refreshMe = useCallback(async () => {
    const { data: s } = await supabase.auth.getSession()
    setSession(s.session)
    if (!s.session) {
      setMeId(null)
      return
    }
    const { data, error } = await supabase.rpc('current_participant_id')
    if (!error) setMeId((data as string | null) ?? null)
  }, [])

  useEffect(() => {
    refreshMe().finally(() => setAuthReady(true))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      if (s) supabase.realtime.setAuth(s.access_token)
    })
    return () => data.subscription.unsubscribe()
  }, [refreshMe])

  useEffect(() => {
    if (meId) resyncPush()
  }, [meId])

  const logout = useCallback(async () => {
    await disablePush().catch(() => {})
    await supabase.rpc('logout_device')
    await supabase.auth.signOut()
    setMeId(null)
  }, [])

  const base = useLive(
    ['participants', 'settings'],
    async () => {
      if (!meId) return null
      const [participants, settings] = await Promise.all([
        q(supabase.from('participants').select('*').order('slot')),
        q(supabase.from('settings').select('*').eq('id', 1).single()),
      ])
      return { participants: participants as Participant[], settings: settings as Settings }
    },
    [meId],
  )

  const ledger = useLive(
    ['round_results', 'vote_rounds', 'predictions', 'prediction_questions', 'ski_stats', 'bonus_points', 'awards', 'bingo_wins', 'challenge_submissions', 'daily_challenges', 'duels', 'duo_pairs'],
    async () => (meId ? ((await q(supabase.from('points_ledger').select('*'))) as LedgerRow[]) : []),
    [meId],
  )

  // Als de beheerder deze deelnemer deactiveert of uitlogt, opnieuw controleren.
  useEffect(() => {
    if (meId && base.data && !base.data.participants.some((p) => p.id === meId && p.active)) refreshMe()
  }, [base.data, meId, refreshMe])

  const now = useNow(60_000)
  const today = viennaDate(new Date(now))

  const value = useMemo<AppState>(() => {
    const participants = base.data?.participants ?? []
    const settings = base.data?.settings ?? null
    const byId = new Map(participants.map((p) => [p.id, p]))
    return {
      session,
      meId,
      me: meId ? byId.get(meId) ?? null : null,
      participants,
      byId,
      settings,
      ledger: ledger.data ?? [],
      today,
      days: settings ? tripDays(settings.trip_start, settings.trip_end) : [],
      dayNumber: settings ? tripDayNumber(today, settings.trip_start, settings.trip_end) : null,
      ready: authReady && (!meId || (!!base.data && ledger.data !== null)),
      loadError: meId ? base.error ?? ledger.error : null,
      refreshMe,
      logout,
    }
  }, [session, meId, base.data, ledger.data, base.error, ledger.error, today, authReady, refreshMe, logout])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApp() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useApp buiten AppProvider')
  return c
}
