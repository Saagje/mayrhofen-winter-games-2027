import { useState } from 'react'
import { Medal } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q } from '../lib/supabase'
import { badgeList, earned, type BadgeData } from '../lib/badges'
import { Avatar, PageHeader, Spinner, Tabs } from '../components/ui'
import { num } from '../lib/format'

export async function loadBadgeData(): Promise<BadgeData> {
  const [ski, photos, plikes, quotes, drinks, fines, duels, bwins, subs, duos, spins, dumb] = await Promise.all([
    q(supabase.from('ski_stats').select('*')),
    q(supabase.from('photos').select('id,participant_id')),
    q(supabase.from('photo_likes').select('photo_id,participant_id')),
    q(supabase.from('quotes').select('id,speaker_id')),
    q(supabase.from('drinks').select('participant_id')),
    q(supabase.from('fines').select('participant_id,amount_cents')),
    q(supabase.from('duels').select('winner_id').eq('status', 'afgerond')),
    q(supabase.from('bingo_wins').select('*')),
    q(supabase.from('challenge_submissions').select('participant_id,status')),
    q(supabase.from('duo_pairs').select('a_id,b_id,c_id,status')),
    q(supabase.from('wheel_spins').select('spinner_id')),
    q(supabase.from('dumb_things').select('participant_id')),
  ])
  return { ski, photos, plikes, quotes, drinks, fines, duels, bwins, subs, duos, spins, dumb } as BadgeData
}

export default function Badges() {
  const { meId, participants, byId } = useApp()
  const [tab, setTab] = useState<'mijn' | 'iedereen'>('mijn')
  const [who, setWho] = useState(meId ?? '')
  const data = useLive(['ski_stats', 'photos', 'photo_likes', 'quotes', 'drinks', 'fines', 'duels', 'bingo_wins', 'challenge_submissions', 'duo_pairs', 'wheel_spins', 'dumb_things'], loadBadgeData)
  if (!data.data) return <Spinner />
  const badges = badgeList(data.data)
  const active = participants.filter((p) => p.active)
  const person = byId.get(who)
  const board = active.map((p) => ({ p, n: earned(badges, p).length })).sort((a, b) => b.n - a.n)

  return (
    <div>
      <PageHeader title="Prestaties" subtitle={`${badges.length} badges te verdienen`} icon={<Medal className="text-ice-300" />} />
      <Tabs value={tab} onChange={setTab} options={[{ value: 'mijn', label: who === meId ? 'Mijn badges' : `Badges van ${person?.name}` }, { value: 'iedereen', label: 'Iedereen' }]} />
      {tab === 'mijn' && person && (
        <div className="grid grid-cols-2 gap-2">
          {badges.map((b) => {
            const v = b.value(person.id)
            const got = v >= b.goal
            const pct = Math.min(100, (v / b.goal) * 100)
            return (
              <div key={b.id} className={`rounded-3xl p-3 text-center ${got ? 'bg-gradient-to-br from-gold/30 to-orange-500/30 ring-1 ring-gold/60' : 'bg-white/5'}`}>
                <p className={`text-4xl ${got ? '' : 'opacity-30 grayscale'}`}>{b.emoji}</p>
                <p className="mt-1 text-sm font-bold">{b.name}</p>
                <p className="text-[11px] text-white/60">{b.desc}</p>
                {!got && !b.unique && (
                  <>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-orange-500" style={{ width: `${pct}%` }} /></div>
                    <p className="mt-1 text-[10px] text-white/40">{num(v, v < 10 && v % 1 ? 1 : 0)} / {num(b.goal)}</p>
                  </>
                )}
                {got && <p className="mt-1 text-[11px] font-semibold text-gold">Behaald ✓</p>}
              </div>
            )
          })}
        </div>
      )}
      {tab === 'iedereen' && (
        <div className="card divide-y divide-white/5">
          {board.map(({ p, n }) => (
            <button key={p.id} onClick={() => { setWho(p.id); setTab('mijn') }} className="flex w-full items-center gap-3 px-4 py-3 text-left">
              <Avatar p={p} size={34} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{p.name}</p>
                <p className="truncate text-sm">{earned(badges, p).map((b) => b.emoji).join(' ') || <span className="text-white/40">nog geen badges</span>}</p>
              </div>
              <span className="h-display text-xl">{n}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
