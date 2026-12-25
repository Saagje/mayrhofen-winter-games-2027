import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Maximize, X, Heart } from 'lucide-react'
import confetti from 'canvas-confetti'
import { medalStates } from '../components/Medals'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { useSignedUrls } from '../hooks/useSignedUrls'
import { supabase, q, rpc } from '../lib/supabase'
import { computeStandings, rankBy } from '../lib/standings'
import type { BingoWin, Duel, MorningQuestion, DumbThing, Photo, PhotoLike, Quote, QuoteLike, RoundResult, SkiStat, VoteCategory, VoteRound } from '../lib/types'
import { Avatar, Spinner, medalFor, ringFor } from '../components/ui'
import { Podium } from '../components/Podium'
import { Backdrop } from '../components/Mountains'
import { minutesToText } from '../lib/time'
import { euro, num } from '../lib/format'

type MorningTotal = { question_id: string; answer_id: string; votes: number }

const COLORS = ['#ff7a1a', '#f6c544', '#9dd7f2', '#ffffff', '#3aa8dd']
function boom(big = false) {
  const end = Date.now() + (big ? 3500 : 900)
  const frame = () => {
    confetti({ particleCount: big ? 9 : 5, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors: COLORS })
    confetti({ particleCount: big ? 9 : 5, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors: COLORS })
    if (Date.now() < end) requestAnimationFrame(frame)
  }
  frame()
}

export default function Finale() {
  const { settings, me, participants, ledger, today, byId } = useApp()
  const [step, setStep] = useState(0)
  const data = useLive(['ski_stats', 'round_results', 'photos', 'photo_likes', 'vote_rounds'], async () => {
    const [ski, results, rounds, cats, photos, likes, quotes, qlikes, dumb, dumbRes, drinks, fines, bwins, duels, subs, mq, mt, falls, fingers, dice] = await Promise.all([
      q(supabase.from('ski_stats').select('*')),
      q(supabase.from('round_results').select('*')),
      q(supabase.from('vote_rounds').select('*').eq('status', 'gepubliceerd')),
      q(supabase.from('vote_categories').select('*').order('sort')),
      q(supabase.from('photos').select('*')),
      q(supabase.from('photo_likes').select('photo_id,participant_id')),
      q(supabase.from('quotes').select('*')),
      q(supabase.from('quote_likes').select('*')),
      q(supabase.from('dumb_things').select('*')),
      rpc<{ dumb_thing_id: string; votes: number }[]>('dumb_results').catch(() => []),
      q(supabase.from('drinks').select('participant_id')),
      q(supabase.from('fines').select('participant_id,amount_cents')),
      q(supabase.from('bingo_wins').select('*').order('achieved_at')),
      q(supabase.from('duels').select('*').eq('status', 'afgerond')),
      q(supabase.from('challenge_submissions').select('participant_id').eq('status', 'goedgekeurd')),
      q(supabase.from('morning_questions').select('*').order('sort')),
      rpc<MorningTotal[]>('morning_totals').catch(() => [] as MorningTotal[]),
      q(supabase.from('falls').select('participant_id')),
      q(supabase.from('finger_games').select('loser_id')),
      q(supabase.from('dice_games').select('loser_id, rolls')),
    ])
    const pub = new Set((rounds as VoteRound[]).map((r) => r.id))
    return { rounds: rounds as VoteRound[], allResults: results as RoundResult[], ski: ski as SkiStat[], results: (results as RoundResult[]).filter((r) => pub.has(r.round_id)), cats: cats as VoteCategory[], photos: photos as Photo[], likes: likes as PhotoLike[], quotes: quotes as Quote[], qlikes: qlikes as QuoteLike[], dumb: dumb as DumbThing[], dumbRes,
      drinks: drinks as { participant_id: string }[], fines: fines as { participant_id: string; amount_cents: number }[], bwins: bwins as BingoWin[],
      duels: duels as Duel[], subs: subs as { participant_id: string }[], mq: mq as MorningQuestion[], mt, falls: falls as { participant_id: string }[], fingers: (fingers as { loser_id: string }[]).map((g) => ({ participant_id: g.loser_id })),
      dice: (dice as { loser_id: string }[]).map((g) => ({ participant_id: g.loser_id })),
      mexico: (dice as { rolls: { p: string; score: number }[] }[]).flatMap((g) => g.rolls.filter((t) => t.score === 1000).map((t) => ({ participant_id: t.p }))) }
  })

  const allowed = settings?.finale_active || me?.is_admin
  const standings = computeStandings(participants, ledger, { today, base: settings?.start_points ?? 0 })
  const [count, setCount] = useState(9)
  const go = useCallback((d: number) => setStep((s) => Math.max(0, Math.min(count - 1, s + d))), [count])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowRight', ' ', 'PageDown', 'Enter'].includes(e.key)) go(1)
      if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  useEffect(() => {
    if (step === count - 2) boom(false)
    if (step === count - 1) boom(true)
  }, [step, count])

  const topLiked = (() => {
    if (!data.data) return []
    const c = new Map<string, number>()
    data.data.likes.forEach((l) => c.set(l.photo_id, (c.get(l.photo_id) ?? 0) + 1))
    return data.data.photos.map((p) => ({ p, n: c.get(p.id) ?? 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3)
  })()
  const photoUrls = useSignedUrls(topLiked.map((x) => x.p.path))

  if (!allowed)
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <Backdrop />
        <div className="card max-w-md p-8">
          <p className="text-6xl">🎬</p>
          <h1 className="h-display mt-3 text-3xl">De Awardshow</h1>
          <p className="mt-2 text-white/70">De Finaleavond wordt op de laatste avond door de beheerder geopend. Tot dan!</p>
          <Link to="/" className="btn-primary mt-5">Terug naar de app</Link>
        </div>
      </div>
    )
  if (!data.data) return <Spinner />
  const d = data.data
  const tot = d.ski.reduce((a, s) => ({ km: a.km + Number(s.km), v: a.v + s.vertical_m, r: a.r + s.runs, l: a.l + s.lifts, m: a.m + s.ski_minutes }), { km: 0, v: 0, r: 0, l: 0, m: 0 })

  // Winnaar per categorie over de hele week: meeste punten in die categorie, daarna meeste stemmen.
  const catWinners = d.cats
    .map((c) => {
      const rs = d.results.filter((r) => r.category_id === c.id)
      const agg = new Map<string, { pts: number; votes: number }>()
      rs.forEach((r) => {
        const a = agg.get(r.participant_id) ?? { pts: 0, votes: 0 }
        agg.set(r.participant_id, { pts: a.pts + r.points, votes: a.votes + r.votes })
      })
      const arr = [...agg.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].votes - a[1].votes)
      if (!arr.length) return null
      const best = arr.filter((x) => x[1].pts === arr[0][1].pts && x[1].votes === arr[0][1].votes)
      return { c, winners: best.map((x) => byId.get(x[0])!).filter(Boolean), pts: arr[0][1].pts }
    })
    .filter(Boolean) as { c: VoteCategory; winners: NonNullable<ReturnType<typeof byId.get>>[]; pts: number }[]

  const predStandings = computeStandings(participants, ledger, { sources: ['voorspellingen'] })
  const bestPred = predStandings.filter((s) => s.rank === 1 && s.points > 0)
  const winners = standings.filter((s) => s.rank === 1)
  const skiByP = (pid: string) => d.ski.filter((s) => s.participant_id === pid).reduce((a, s) => a + Number(s.km), 0)
  const medals = (pid: string) => d.results.filter((r) => r.participant_id === pid).length
  const kmRanks = rankBy(participants.filter((p) => p.active), (p) => skiByP(p.id))

  const topQuotes = d.quotes
    .map((x) => ({ x, n: d.qlikes.filter((l) => l.quote_id === x.id).length }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
  const dumbTop = [...d.dumbRes].sort((a, b) => b.votes - a.votes)
  const dumbWinners = dumbTop.filter((r) => r.votes === dumbTop[0]?.votes).map((r) => ({ item: d.dumb.find((i) => i.id === r.dumb_thing_id), votes: r.votes })).filter((x) => x.item)
  const extraSlides: ReactNode[] = []
  // Ochtendvragen: wie werd per vraag het vaakst gekozen?
  const morningKings = d.mq
    .map((mq) => {
      const rows = d.mt.filter((r) => r.question_id === mq.id).sort((a, b) => b.votes - a.votes)
      return rows.length ? { mq, top: rows.filter((r) => r.votes === rows[0].votes), votes: rows[0].votes } : null
    })
    .filter(Boolean) as { mq: MorningQuestion; top: MorningTotal[]; votes: number }[]
  if (morningKings.length)
    extraSlides.push(
      <div key="mq" className="w-full max-w-6xl">
        <Title kicker="Elke ochtend weer" title="De ochtendvragen" />
        <div className="grid grid-cols-1 gap-[1.4vmin] md:grid-cols-2">
          {morningKings.map((k, i) => (
            <div key={k.mq.id} className="card animate-pop flex items-center gap-[1.5vmin] p-[1.6vmin]" style={{ animationDelay: `${i * 200}ms` }}>
              <div className="min-w-0 flex-1">
                <p className="text-[1.9vmin] text-ice-300">{k.mq.question}</p>
                <p className="text-[2.8vmin] font-bold">{k.top.map((r) => byId.get(r.answer_id)?.name).join(' & ')} <span className="text-[2vmin] font-normal text-orange-400">· {k.votes}×</span></p>
              </div>
              <Avatar p={byId.get(k.top[0].answer_id)} size={56} ring="gold" />
            </div>
          ))}
        </div>
      </div>,
    )
  // Bijzondere titels uit de spellen
  const countBy = <R extends { participant_id: string }>(rows: R[], w: (r: R) => number = () => 1) => {
    const m = new Map<string, number>()
    rows.forEach((r) => m.set(r.participant_id, (m.get(r.participant_id) ?? 0) + w(r)))
    const arr = [...m.entries()].sort((a, b) => b[1] - a[1])
    return arr.length ? { ids: arr.filter((x) => x[1] === arr[0][1]).map((x) => x[0]), n: arr[0][1] } : null
  }
  const duelWins = countBy(d.duels.filter((x) => x.winner_id).map((x) => ({ participant_id: x.winner_id! })))
  const finesTop = countBy(d.fines, (r) => r.amount_cents)
  const potTotal = d.fines.reduce((a, f) => a + f.amount_cents, 0)
  const drinkTop = countBy(d.drinks)
  const fallTop = countBy(d.falls)
  const fingerTop = countBy(d.fingers)
  const diceTop = countBy(d.dice)
  const mexicoTop = countBy(d.mexico)
  const subTop = countBy(d.subs)
  const bingoFirst = d.bwins.find((w) => w.kind === 'kaart') ?? d.bwins.find((w) => w.kind === 'rij')
  const titles = [
    drinkTop && { e: '🍺', t: 'Drankkoning', ids: drinkTop.ids, v: `${drinkTop.n} drankjes` },
    fallTop && { e: '🤸', t: 'Valkoning', ids: fallTop.ids, v: `${fallTop.n} keer gevallen` },
    fingerTop && { e: '☝️', t: 'Grootste verliezer bij Vingeren', ids: fingerTop.ids, v: `${fingerTop.n} keer verloren` },
    diceTop && { e: '🎲', t: 'Grootste verliezer bij Mexen', ids: diceTop.ids, v: `${diceTop.n} keer verloren` },
    mexicoTop && { e: '🌵', t: 'Mexico-koning', ids: mexicoTop.ids, v: `${mexicoTop.n}× Mexico gegooid` },
    duelWins && { e: '⚔️', t: 'Duelkampioen', ids: duelWins.ids, v: `${duelWins.n} gewonnen` },
    subTop && { e: '🎯', t: 'Opdrachtenkoning', ids: subTop.ids, v: `${subTop.n} opdrachten` },
    bingoFirst && { e: '🎱', t: bingoFirst.kind === 'kaart' ? 'Eerste volle bingokaart' : 'Eerste bingo', ids: [bingoFirst.participant_id], v: '' },
    finesTop && { e: '💸', t: 'Grootste boetebetaler', ids: finesTop.ids, v: euro(finesTop.n) },
  ].filter(Boolean) as { e: string; t: string; ids: string[]; v: string }[]
  if (titles.length)
    extraSlides.push(
      <div key="titles" className="w-full max-w-6xl">
        <Title kicker="Eer wie eer toekomt" title="Bijzondere titels" />
        <div className="grid grid-cols-1 gap-[1.6vmin] md:grid-cols-2">
          {titles.map((x, i) => (
            <div key={x.t} className="card animate-pop flex items-center gap-[2vmin] p-[2vmin]" style={{ animationDelay: `${i * 300}ms` }}>
              <span className="text-[6vmin]">{x.e}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[2vmin] text-ice-300">{x.t}</p>
                <p className="text-[3.2vmin] font-bold">{x.ids.map((id) => byId.get(id)?.name).join(' & ')}</p>
                {x.v && <p className="text-[2vmin] text-orange-400">{x.v}</p>}
              </div>
              <Avatar p={byId.get(x.ids[0])} size={72} ring="gold" />
            </div>
          ))}
        </div>
        {potTotal > 0 && <p className="mt-[3vmin] text-center text-[3vmin]">💰 De boetepot: <b className="gold-text">{euro(potTotal)}</b>. Proost! 🍻</p>}
      </div>,
    )
  if (topQuotes.length)
    extraSlides.push(
      <div key="q" className="w-full max-w-5xl">
        <Title kicker="Het gouden boekje" title="Quote van de Piste" />
        <div className="grid gap-[2vmin]">
          {topQuotes.map(({ x, n }, i) => (
            <div key={x.id} className="card animate-pop p-[2.5vmin]" style={{ animationDelay: `${i * 400}ms` }}>
              <p className="h-display text-[3.6vmin] leading-snug">“{x.quote}”</p>
              <p className="mt-2 flex items-center gap-2 text-[2.2vmin] text-white/70">
                {x.speaker_id && <Avatar p={byId.get(x.speaker_id)} size={36} />}— {x.speaker_id ? byId.get(x.speaker_id)?.name : 'onbekend'} <span className="ml-auto text-orange-400">❤ {n}</span>
              </p>
            </div>
          ))}
        </div>
      </div>,
    )
  if (dumbWinners.length && settings?.dumb_voting === 'gepubliceerd')
    extraSlides.push(
      <div key="dumb" className="max-w-5xl text-center">
        <Title kicker="Met afstand" title="Domste actie van de vakantie" />
        {dumbWinners.map(({ item, votes }) => (
          <div key={item!.id} className="animate-pop mb-[3vmin] flex flex-col items-center">
            <span className="text-[10vmin] leading-none">🤦</span>
            <p className="h-display mt-2 text-[4.5vmin] leading-tight">{item!.description}</p>
            {item!.participant_id && (
              <div className="mt-3 flex items-center gap-3 text-[3vmin]"><Avatar p={byId.get(item!.participant_id)} size={72} ring="gold" /> {byId.get(item!.participant_id)?.name}</div>
            )}
            <p className="mt-2 text-[2.4vmin] text-orange-400">{votes} stemmen</p>
          </div>
        ))}
      </div>,
    )
  const slides: ReactNode[] = [
    // 0 intro
    <div key="0" className="text-center">
      <p className="text-[2.5vmin] font-bold uppercase tracking-[.5em] text-ice-300">Mayrhofen · 9–16 januari 2027</p>
      <h1 className="h-display mt-4 text-[10vmin] leading-none">Winter Games <span className="text-orange-500">2027</span></h1>
      <p className="gold-text h-display mt-6 text-[7vmin]">De Awardshow</p>
      <p className="mt-8 text-[2.4vmin] text-white/50">Druk op → of tik op “Volgende”</p>
    </div>,
    // 1 groepsstatistieken
    <div key="1" className="w-full max-w-6xl">
      <Title kicker="Samen gepresteerd" title="De groep in cijfers" />
      <div className="grid grid-cols-2 gap-[2vmin] md:grid-cols-3">
        {[['⛷️', num(tot.km, 0), 'kilometers'], ['🏔️', num(tot.v), 'hoogtemeters'], ['↘️', num(tot.r), 'afdalingen'], ['🚡', num(tot.l), 'liftritten'], ['⏱️', minutesToText(tot.m), 'op de latten'], ['📸', num(d.photos.length), "foto's"]].map(([e, v, l], i) => (
          <div key={l} className="card animate-pop p-[2.5vmin] text-center" style={{ animationDelay: `${i * 150}ms` }}>
            <p className="text-[5vmin]">{e}</p>
            <p className="h-display text-[6vmin]">{v}</p>
            <p className="text-[2.2vmin] text-ice-300">{l}</p>
          </div>
        ))}
      </div>
    </div>,
    // 2 categoriewinnaars
    <div key="2" className="w-full max-w-6xl">
      <Title kicker="Over de hele week" title="Winnaars per categorie" />
      {catWinners.length === 0 ? <p className="text-center text-white/60">Nog geen gepubliceerde stemrondes.</p> : (
        <div className="grid grid-cols-2 gap-[1.5vmin] md:grid-cols-3 lg:grid-cols-4">
          {catWinners.map((w, i) => (
            <div key={w.c.id} className="card animate-pop flex items-center gap-[1.5vmin] p-[1.6vmin]" style={{ animationDelay: `${i * 180}ms` }}>
              <span className="text-[4.5vmin]">{w.c.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[1.8vmin] text-ice-300">{w.c.name}</p>
                <p className="truncate text-[2.6vmin] font-bold">{w.winners.map((p) => p.name).join(' & ')}</p>
              </div>
              <Avatar p={w.winners[0]} size={56} ring="gold" />
            </div>
          ))}
        </div>
      )}
    </div>,
    // medailles
    <div key="medailles" className="w-full max-w-5xl">
      <Title kicker="Wie mag hem houden?" title="De wisselmedailles" />
      <div className="grid gap-[2vmin] md:grid-cols-3">
        {medalStates(d.rounds, d.allResults, d.cats).map((m, i) => (
          <div key={m.slug} className="card animate-pop p-[2.5vmin] text-center" style={{ animationDelay: `${i * 400}ms` }}>
            <p className="text-[7vmin]">{m.icon}</p>
            <p className="text-[2.2vmin] text-ice-300">{m.cat?.emoji} {m.cat?.name}</p>
            {m.leaders.length === 0 ? <p className="mt-2 text-[2.4vmin] text-white/60">Niet uitgereikt</p> : (
              <>
                <div className="mt-2 flex justify-center -space-x-3">{m.leaders.map((id) => <Avatar key={id} p={byId.get(id)} size={110} ring="gold" />)}</div>
                <p className="h-display mt-2 text-[4vmin]">{m.leaders.map((id) => byId.get(id)?.name).join(' & ')}</p>
                <p className="text-[2.4vmin] text-orange-400">{m.wins[0].n}× gewonnen{m.leaders.length > 1 ? ' · gelijk: duel beslist!' : ''}</p>
              </>
            )}
          </div>
        ))}
      </div>
    </div>,
    // 3 foto's
    <div key="3" className="w-full max-w-6xl">
      <Title kicker="Jullie favorieten" title="Meest gelikete foto's" />
      {topLiked.length === 0 ? <p className="text-center text-white/60">Nog geen likes uitgedeeld.</p> : (
        <div className="grid grid-cols-3 gap-[2vmin]">
          {topLiked.map((x, i) => (
            <div key={x.p.id} className="animate-pop overflow-hidden rounded-3xl bg-white/5 ring-2 ring-white/10" style={{ animationDelay: `${i * 300}ms` }}>
              <div className="aspect-[4/5] bg-black">{photoUrls[x.p.path] && <img src={photoUrls[x.p.path]} className="h-full w-full object-cover" alt="" />}</div>
              <div className="flex items-center gap-2 p-[1.5vmin] text-[2.2vmin]">
                <span>{medalFor(i + 1)}</span>
                <span className="flex-1 truncate">{byId.get(x.p.participant_id)?.name}</span>
                <Heart className="fill-orange-500 text-orange-500" size={20} /> {x.n}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>,
    // 4 beste voorspeller
    <div key="4" className="text-center">
      <Title kicker="Helderziend" title="Beste voorspeller" />
      {bestPred.length === 0 ? <p className="text-white/60">Er zijn nog geen voorspellingen beoordeeld.</p> : (
        <div className="flex flex-wrap justify-center gap-[4vmin]">
          {bestPred.map((s) => (
            <div key={s.participant.id} className="animate-pop flex flex-col items-center">
              <span className="text-[7vmin]">🔮</span>
              <Avatar p={s.participant} size={180} ring="gold" />
              <p className="h-display mt-3 text-[6vmin]">{s.participant.name}</p>
              <p className="text-[3vmin] text-orange-400">{s.points} punten · {s.points / 3} juist</p>
            </div>
          ))}
        </div>
      )}
    </div>,
    // 5 persoonlijke overzichten
    <div key="5" className="w-full max-w-7xl">
      <Title kicker="Iedereen een kampioen" title="Persoonlijke vakantieoverzichten" />
      <div className="grid grid-cols-2 gap-[1.2vmin] sm:grid-cols-3 lg:grid-cols-6">
        {standings.map((s, i) => (
          <div key={s.participant.id} className="card animate-pop flex flex-col items-center p-[1.4vmin] text-center" style={{ animationDelay: `${i * 60}ms` }}>
            <Avatar p={s.participant} size={64} ring={ringFor(s.rank)} />
            <p className="mt-1 w-full truncate text-[2vmin] font-bold">{s.participant.name}</p>
            <p className="text-[1.6vmin] text-orange-400">#{s.rank} · {s.points} pt</p>
            <p className="text-[1.5vmin] text-white/60">{num(skiByP(s.participant.id), 0)} km (#{kmRanks.get(s.participant)}) · {medals(s.participant.id)} 🏅</p>
          </div>
        ))}
      </div>
    </div>,
    ...extraSlides,
    // 6 eindklassement 4+
    <div key="6" className="w-full max-w-4xl">
      <Title kicker="Definitief" title="Eindklassement" />
      <div className="grid grid-cols-1 gap-[1vmin] md:grid-cols-2">
        {standings.filter((s) => s.rank > 3).map((s, i, arr) => (
          <div key={s.participant.id} className="animate-fade flex items-center gap-[1.5vmin] rounded-2xl bg-white/5 px-[2vmin] py-[1vmin]" style={{ animationDelay: `${(arr.length - i) * 120}ms` }}>
            <span className="w-[5vmin] text-[2.6vmin] font-bold text-white/60">{s.rank}</span>
            <Avatar p={s.participant} size={44} />
            <span className="flex-1 truncate text-[2.6vmin] font-semibold">{s.participant.name}</span>
            <span className="text-[2.8vmin] font-extrabold">{s.points}</span>
          </div>
        ))}
      </div>
    </div>,
    // 7 podium
    <div key="7" className="w-full max-w-5xl">
      <Title kicker="Het moment suprême" title="De top drie" />
      <Podium big entries={standings.filter((s) => s.rank <= 3).map((s) => ({ participant: s.participant, place: s.rank, value: `${s.points} punten` }))} />
    </div>,
    // 8 grote winnaar
    <div key="8" className="text-center">
      <p className="text-[3vmin] font-bold uppercase tracking-[.4em] text-ice-300">De grote winnaar van de</p>
      <p className="h-display text-[5vmin]">Mayrhofen Winter Games 2027</p>
      <div className="mt-[4vmin] flex flex-wrap justify-center gap-[5vmin]">
        {winners.map((s) => (
          <div key={s.participant.id} className="animate-pop flex flex-col items-center" style={{ animationDelay: '400ms' }}>
            <span className="text-[10vmin] leading-none">🏆</span>
            <Avatar p={s.participant} size={240} ring="gold" />
            <p className="gold-text h-display mt-4 text-[10vmin] leading-none">{s.participant.name}</p>
            <p className="mt-2 text-[3.5vmin] text-orange-400">{s.points} punten</p>
          </div>
        ))}
      </div>
    </div>,
  ]

  if (slides.length !== count) setTimeout(() => setCount(slides.length))
  return (
    <div className="relative flex min-h-dvh flex-col">
      <Backdrop />
      <div className="safe-top flex items-center justify-between p-3">
        <Link to="/" className="rounded-full bg-white/10 p-2.5" aria-label="Sluiten"><X size={20} /></Link>
        <div className="flex gap-1">{slides.map((_, i) => <button key={i} onClick={() => setStep(i)} className={`h-2 rounded-full transition-all ${i === step ? 'w-8 bg-orange-500' : 'w-2 bg-white/30'}`} aria-label={`Dia ${i + 1}`} />)}</div>
        <button onClick={() => document.documentElement.requestFullscreen?.()} className="rounded-full bg-white/10 p-2.5" aria-label="Volledig scherm"><Maximize size={20} /></button>
      </div>
      <div key={step} className="animate-fade flex flex-1 items-center justify-center px-[3vmin] py-[2vmin]">{slides[step]}</div>
      <div className="safe-bottom flex justify-between p-4">
        <button onClick={() => go(-1)} disabled={step === 0} className="btn-ghost"><ChevronLeft /> Vorige</button>
        <button onClick={() => go(1)} disabled={step === slides.length - 1} className="btn-primary">Volgende <ChevronRight /></button>
      </div>
    </div>
  )
}

function Title({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="mb-[3vmin] text-center">
      <p className="text-[2.2vmin] font-bold uppercase tracking-[.4em] text-ice-300">{kicker}</p>
      <h2 className="h-display text-[6vmin] leading-tight">{title}</h2>
    </div>
  )
}
