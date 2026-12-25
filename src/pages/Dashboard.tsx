import { Link } from 'react-router-dom'
import { Dices, Hand, PersonStanding, Map as MapIcon, Info as InfoIcon, Medal, Users, Disc3, Grid3x3, Target, Swords, Beer, Frown, Sunrise, MessageSquareQuote, Vote, MountainSnow, Camera, Wallet, CircleHelp, ChevronRight, Sparkles } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive, useNow } from '../hooks/useLive'
import { supabase, q } from '../lib/supabase'
import { computeStandings } from '../lib/standings'
import type { DuoPair, Challenge, Duel, Activity, Photo, RoundResult, SkiStat, VoteCategory, VoteRound } from '../lib/types'
import { Countdown } from '../components/Countdown'
import { HomeExtras } from '../components/HomeExtras'
import { Avatar, Section, medalFor } from '../components/ui'
import { formatDay, minutesToText, timeAgo } from '../lib/time'
import { num } from '../lib/format'
import { useSignedUrls } from '../hooks/useSignedUrls'
import { morningOpen } from './Morning'
import { Weather } from '../components/Weather'
import { PushToggle } from '../components/PushToggle'


const HIDDEN_EXTRAS = true
const SHOW_MORNING = false

export default function Dashboard() {
  const { me, meId, participants, byId, ledger, settings, today, dayNumber, days } = useApp()

  const data = useLive(
    ['vote_rounds', 'ski_stats', 'photos', 'activity', 'round_results', 'vote_categories', 'daily_challenges', 'duels', 'duo_pairs'],
    async () => {
      const [rounds, ski, photos, activity, cats, challenges, duels, duos] = await Promise.all([
        q(supabase.from('vote_rounds').select('*').in('status', ['open', 'gepubliceerd']).order('day', { ascending: false })),
        q(supabase.from('ski_stats').select('*').eq('participant_id', meId!)),
        q(supabase.from('photos').select('*').order('created_at', { ascending: false }).limit(6)),
        q(supabase.from('activity').select('*').order('created_at', { ascending: false }).limit(12)),
        q(supabase.from('vote_categories').select('*')),
        q(supabase.from('daily_challenges').select('*').eq('day', today)),
        q(supabase.from('duels').select('*').or(`and(status.eq.voorgesteld,opponent_id.eq.${meId}),and(status.eq.geaccepteerd,daily_day.eq.${today},or(challenger_id.eq.${meId},opponent_id.eq.${meId}))`)),
        q(supabase.from('duo_pairs').select('*').eq('day', today)),
      ])
      const lastPublished = (rounds as VoteRound[]).filter((r) => r.status === 'gepubliceerd').sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''))[0]
      const results = lastPublished ? ((await q(supabase.from('round_results').select('*').eq('round_id', lastPublished.id).eq('place', 1))) as RoundResult[]) : []
      return {
        open: (rounds as VoteRound[]).filter((r) => r.status === 'open'),
        lastPublished,
        results,
        ski: ski as SkiStat[],
        photos: photos as Photo[],
        activity: activity as Activity[],
        cats: new Map((cats as VoteCategory[]).map((c) => [c.id, c])),
        challenges: challenges as Challenge[],
        duels: duels as Duel[],
        myDuo: (duos as DuoPair[]).find((d) => [d.a_id, d.b_id, d.c_id].includes(meId)),
      }
    },
    [meId, today],
  )

  const standings = computeStandings(participants, ledger, { today, base: settings?.start_points ?? 0 })
  const mine = standings.find((s) => s.participant.id === meId)
  const todayPoints = ledger.filter((r) => r.participant_id === meId && r.day === today).reduce((a, r) => a + r.points, 0)
  const thumbs = useSignedUrls((data.data?.photos ?? []).map((p) => p.thumb_path))
  const skiToday = data.data?.ski.find((s) => s.day === today)
  const skiTotal = (data.data?.ski ?? []).reduce((a, s) => ({ km: a.km + Number(s.km), vertical: a.vertical + s.vertical_m, runs: a.runs + s.runs, min: a.min + s.ski_minutes }), { km: 0, vertical: 0, runs: 0, min: 0 })
  const now = useNow(60_000)
  // Ochtendvragen zijn verborgen (keuze Faissal, 22 dec); op true zetten om terug te halen.
  const morning = SHOW_MORNING && !!settings && morningOpen(today, settings.trip_start, settings.trip_end, settings.morning_deadline ?? '12:00', now)
  const before = settings && today < settings.trip_start
  const after = settings && today > settings.trip_end

  return (
    <div className="safe-top mt-2">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.25em] text-ice-300">Winter Games 2027</p>
          <h1 className="h-display text-3xl">Hoi {me?.name} 👋</h1>
        </div>
        <Link to={`/profiel/${meId}`}><Avatar p={me} size={48} ring="ice" /></Link>
      </div>

      {/* Hero */}
      <div className="card relative mb-5 overflow-hidden p-5">
        <div className="absolute -right-8 -top-10 text-[9rem] opacity-10">🏔️</div>
        {before && settings ? (
          <>
            <p className="mb-3 font-semibold text-ice-200">Nog even geduld… vertrek naar Mayrhofen over</p>
            <Countdown start={settings.trip_start} />
          </>
        ) : after ? (
          <>
            <p className="text-sm font-semibold uppercase tracking-wider text-ice-300">Vakantie voorbij</p>
            <p className="h-display text-2xl">Wat een week! 🏆</p>
            <div className="mt-3 flex gap-2"><Link to="/wrapped" className="btn-primary btn-sm">Jouw week ✨</Link><Link to="/finale" className="btn-ghost btn-sm">Awardshow</Link></div>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold uppercase tracking-wider text-ice-300">{formatDay(today)}</p>
            <p className="h-display text-4xl">Dag {dayNumber} <span className="text-white/40">van {days.length}</span></p>
            <div className="mt-3 flex gap-1">
              {days.map((d, i) => (
                <span key={d} className={`h-2 flex-1 rounded-full ${i + 1 < (dayNumber ?? 0) ? 'bg-ice-400' : i + 1 === dayNumber ? 'bg-orange-500' : 'bg-white/15'}`} />
              ))}
            </div>
            {settings?.return_at && new Date(settings.return_at).getTime() > Date.now() && (
              <div className="mt-4">
                <p className="mb-2 text-sm font-semibold text-ice-200">🚗 Vertrek naar huis over</p>
                <Countdown at={settings.return_at} />
              </div>
            )}
          </>
        )}
      </div>

      {/* Positie */}
      <Link to="/klassement" className="mb-5 grid grid-cols-3 gap-3">
        <div className="card p-4 text-center">
          <p className="text-xs font-semibold text-ice-300">Positie</p>
          <p className="h-display text-3xl">{mine && mine.earned !== 0 ? (medalFor(mine.rank) ?? `#${mine.rank}`) : '–'}</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-xs font-semibold text-ice-300">Punten</p>
          <p className="h-display text-3xl text-orange-400">{mine?.points ?? 0}</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-xs font-semibold text-ice-300">Vandaag</p>
          <p className="h-display text-3xl">+{todayPoints}</p>
        </div>
      </Link>

      <PushToggle compact />
      <HomeExtras />
      {data.data?.duels.map((d) => (
        <Link key={d.id} to="/duels" className="mb-3 flex items-center gap-3 rounded-3xl bg-gradient-to-r from-red-500 to-orange-500 p-4 shadow-lg">
          <Swords size={26} />
          <div className="flex-1">
            <p className="font-bold">{d.daily_day ? `Jouw duel van vandaag: tegen ${byId.get(d.challenger_id === meId ? d.opponent_id : d.challenger_id)?.name}` : `${byId.get(d.challenger_id)?.name} daagt je uit!`}</p>
            <p className="text-sm text-white/85">{d.title} · {d.stake} pt</p>
          </div>
          <ChevronRight />
        </Link>
      ))}
      {/* Dagopdrachten en duo-opdrachten zijn verborgen (keuze Faissal, 22 dec) */}
      {HIDDEN_EXTRAS || data.data?.challenges.map((c) => (
        <Link key={c.id} to="/opdrachten" className="mb-3 flex items-center gap-3 rounded-3xl border border-orange-500/50 bg-orange-500/15 p-4">
          <Target size={26} className="text-orange-400" />
          <div className="flex-1"><p className="text-xs font-bold uppercase tracking-wider text-orange-300">Opdracht van de dag · {c.points} pt</p><p className="font-bold">{c.title}</p></div>
          <ChevronRight />
        </Link>
      ))}
      {!HIDDEN_EXTRAS && data.data?.myDuo && data.data.myDuo.status !== 'goedgekeurd' && (
        <Link to="/duos" className="mb-3 flex items-center gap-3 rounded-3xl border border-ice-400/40 bg-ice-400/10 p-4">
          <Users size={26} className="text-ice-300" />
          <div className="flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-ice-300">Jouw duo vandaag: {[data.data.myDuo.a_id, data.data.myDuo.b_id, data.data.myDuo.c_id].filter((x) => x && x !== meId).map((x) => byId.get(x!)?.name).join(' & ')}</p>
            <p className="font-bold">{data.data.myDuo.task}</p>
          </div>
          <ChevronRight />
        </Link>
      )}
      {morning && (
        <Link to="/ochtend" className="mb-3 flex items-center gap-3 rounded-3xl bg-gradient-to-r from-gold to-orange-500 p-4 text-navy-900 shadow-[0_10px_30px_rgba(246,197,68,.25)]">
          <Sunrise size={28} />
          <div className="flex-1">
            <p className="font-bold">Goedemorgen! ☀️ Ochtendvragen</p>
            <p className="text-sm text-navy-900/80">Voorspel wie het vandaag wordt. Invullen tot {settings?.morning_deadline?.slice(0, 5)}</p>
          </div>
          <ChevronRight />
        </Link>
      )}
      {settings?.dumb_voting === 'open' && (
        <Link to="/domme-dingen" className="mb-3 flex items-center gap-3 rounded-3xl bg-gradient-to-r from-orange-500 to-orange-600 p-4 shadow-lg">
          <span className="text-2xl">🤦</span>
          <div className="flex-1"><p className="font-bold">Stem op het domste ding van de vakantie</p></div>
          <ChevronRight />
        </Link>
      )}
      {/* Actieve stemrondes */}
      {data.data?.open.length ? (
        <Section title="Actieve stemrondes">
          {data.data.open.map((r) => (
            <Link key={r.id} to="/stemmen" className="mb-2 flex items-center gap-3 rounded-3xl bg-gradient-to-r from-orange-500 to-orange-600 p-4 shadow-[0_10px_30px_rgba(255,122,26,.3)]">
              <Vote size={28} />
              <div className="flex-1">
                <p className="font-bold">{r.title}</p>
                <p className="text-sm text-white/80">Breng nu je anonieme stemmen uit</p>
              </div>
              <ChevronRight />
            </Link>
          ))}
        </Section>
      ) : null}

      <Weather />

      {/* Snelkoppelingen */}
      <Section title="Snel naar">
        <div className="grid grid-cols-3 gap-2">
          {[
            { to: '/pistes', icon: MountainSnow, label: 'Pistes' },
            { to: '/kaart', icon: MapIcon, label: 'Kaart' },
            { to: '/ski', icon: MountainSnow, label: 'Mijn kilometers' },
            { to: '/fotos', icon: Camera, label: "Foto's" },
            { to: '/bingo', icon: Grid3x3, label: 'Bingo' },
            { to: '/duels', icon: Swords, label: 'Duels' },
            { to: '/rad', icon: Disc3, label: 'Rad' },
            { to: '/drankjes', icon: Beer, label: 'Drankjes' },
            { to: '/valmeter', icon: PersonStanding, label: 'Valmeter' },
            { to: '/vingeren', icon: Hand, label: 'Vingeren' },
            { to: '/mexen', icon: Dices, label: 'Mexen' },
            { to: '/uitspraken', icon: MessageSquareQuote, label: 'Quote van de Piste' },
            { to: '/domme-dingen', icon: Frown, label: 'Domme dingen' },
            { to: '/voorspellingen', icon: CircleHelp, label: 'Voorspellen' },
            { to: '/uitgaven', icon: Wallet, label: 'Uitgaven' },
            { to: '/prestaties', icon: Medal, label: 'Prestaties' },
            { to: '/info', icon: InfoIcon, label: 'Reisinfo' },
          ].map(({ to, icon: Icon, label }) => (
            <Link key={to} to={to} className="card flex flex-col items-center gap-1.5 py-4 text-xs font-semibold transition active:scale-95">
              <Icon className="text-ice-300" />
              {label}
            </Link>
          ))}
        </div>
      </Section>

      {/* Ski */}
      <Section title="Mijn kilometers" action={<Link to="/ski" className="text-sm text-orange-400">Invoeren</Link>}>
        <div className="card grid grid-cols-4 gap-2 p-4 text-center">
          {[
            ['km', num(skiTotal.km, 1)],
            ['hoogtem.', num(skiTotal.vertical)],
            ['afdalingen', num(skiTotal.runs)],
            ['skitijd', minutesToText(skiTotal.min)],
          ].map(([l, v]) => (
            <div key={l}>
              <p className="h-display text-xl">{v}</p>
              <p className="text-[11px] text-ice-300">{l}</p>
            </div>
          ))}
          <p className="col-span-4 mt-1 text-xs text-white/50">
            {skiToday ? `Vandaag: ${num(Number(skiToday.km), 1)} km · ${skiToday.runs} afdalingen` : 'Totaal van de hele week'}
          </p>
        </div>
      </Section>

      {/* Laatste uitslag */}
      {data.data?.lastPublished && (
        <Section title={`Laatste uitslag · ${data.data.lastPublished.title}`} action={<Link to="/stemmen" className="text-sm text-orange-400">Alles</Link>}>
          <div className="card divide-y divide-white/5">
            {data.data.results.map((r) => {
              const c = data.data!.cats.get(r.category_id)
              return (
                <div key={r.category_id + r.participant_id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="text-xl">{c?.emoji}</span>
                  <span className="flex-1 text-sm text-white/80">{c?.name}</span>
                  <Avatar p={byId.get(r.participant_id)} size={28} ring="gold" />
                  <span className="text-sm font-semibold">{byId.get(r.participant_id)?.name}</span>
                </div>
              )
            })}
          </div>
        </Section>
      )}

      {/* Foto's */}
      <Section title="Recente foto's" action={<Link to="/fotos" className="text-sm text-orange-400">Album</Link>}>
        {data.data?.photos.length ? (
          <div className="grid grid-cols-3 gap-1.5">
            {data.data.photos.map((p) => (
              <Link key={p.id} to={`/fotos?foto=${p.id}`} className="aspect-square overflow-hidden rounded-xl bg-white/5">
                {thumbs[p.thumb_path] && <img src={thumbs[p.thumb_path]} className="h-full w-full object-cover" alt="" />}
              </Link>
            ))}
          </div>
        ) : (
          <Link to="/fotos" className="card block p-4 text-center text-sm text-white/60">Nog geen foto's — plaats de eerste! 📸</Link>
        )}
      </Section>

      {/* Activiteiten */}
      <Section title="Groepsactiviteit">
        <div className="card divide-y divide-white/5">
          {data.data?.activity.length ? (
            data.data.activity.map((a) => {
              const inner = (
                <>
                  {a.participant_id ? <Avatar p={byId.get(a.participant_id)} size={32} /> : <span className="grid h-8 w-8 place-items-center rounded-full bg-orange-500/20"><Sparkles size={16} className="text-orange-400" /></span>}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{a.message}</p>
                    <p className="text-xs text-white/40">{timeAgo(a.created_at)}</p>
                  </div>
                </>
              )
              return a.link ? (
                <Link key={a.id} to={a.link} className="flex items-center gap-3 px-4 py-3">{inner}</Link>
              ) : (
                <div key={a.id} className="flex items-center gap-3 px-4 py-3">{inner}</div>
              )
            })
          ) : (
            <p className="p-4 text-center text-sm text-white/50">Nog geen activiteit.</p>
          )}
        </div>
      </Section>
    </div>
  )
}
