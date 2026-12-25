import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Share2, Sparkles } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc } from '../lib/supabase'
import { computeStandings, rankBy } from '../lib/standings'
import type { BingoMark, BingoWin, ChallengeSub, DumbThing, Drink, Duel, Fine, MorningQuestion, Photo, PhotoLike, Quote, QuoteLike, RoundResult, SkiStat, VoteCategory, VoteRound } from '../lib/types'
import { Avatar, PageHeader, Spinner, medalFor, toast } from '../components/ui'
import { euro, num } from '../lib/format'
import { formatDay } from '../lib/time'
import { DRINKS } from './Drinks'

type MorningTotal = { question_id: string; answer_id: string; votes: number }
type Stat = { emoji: string; title: string; big: string; sub?: string; color: string }

export default function Wrapped() {
  const { meId, me, participants, ledger, today, settings, byId } = useApp()
  const { id } = useParams()
  const pid = id ?? meId ?? ''
  // 'groep' toont het overzicht van de hele groep
  const [who, setWho] = useState(pid)
  const person = byId.get(who)
  const data = useLive([], async () => {
    const [ski, results, rounds, cats, mq, mt, quotes, qlikes, photos, plikes, drinks, fines, marks, bwins, duels, subs, dumb, falls] = await Promise.all([
      q(supabase.from('ski_stats').select('*')),
      q(supabase.from('round_results').select('*')),
      q(supabase.from('vote_rounds').select('id,status').eq('status', 'gepubliceerd')),
      q(supabase.from('vote_categories').select('*')),
      q(supabase.from('morning_questions').select('*')),
      rpc<MorningTotal[]>('morning_totals').catch(() => [] as MorningTotal[]),
      q(supabase.from('quotes').select('*')),
      q(supabase.from('quote_likes').select('*')),
      q(supabase.from('photos').select('id,participant_id')),
      q(supabase.from('photo_likes').select('photo_id,participant_id')),
      q(supabase.from('drinks').select('participant_id,kind,night')),
      q(supabase.from('fines').select('participant_id,amount_cents')),
      q(supabase.from('bingo_marks').select('participant_id,item_id')),
      q(supabase.from('bingo_wins').select('*').order('achieved_at')),
      q(supabase.from('duels').select('*').eq('status', 'afgerond')),
      q(supabase.from('challenge_submissions').select('participant_id,status').eq('status', 'goedgekeurd')),
      q(supabase.from('dumb_things').select('participant_id')),
      q(supabase.from('falls').select('participant_id,kind')),
    ])
    const pub = new Set((rounds as VoteRound[]).map((r) => r.id))
    return {
      ski: ski as SkiStat[], results: (results as RoundResult[]).filter((r) => pub.has(r.round_id)), cats: new Map((cats as VoteCategory[]).map((c) => [c.id, c])),
      mq: new Map((mq as MorningQuestion[]).map((x) => [x.id, x])), mt, quotes: quotes as Quote[], qlikes: qlikes as QuoteLike[], photos: photos as Photo[], plikes: plikes as PhotoLike[],
      drinks: drinks as Drink[], fines: fines as Fine[], marks: marks as BingoMark[], bwins: bwins as BingoWin[], duels: duels as Duel[], subs: subs as ChallengeSub[], dumb: dumb as DumbThing[], falls: falls as { participant_id: string; kind: string }[],
    }
  })

  const open = !!settings && (today >= settings.trip_end || settings.finale_active || !!me?.is_admin)
  if (!open)
    return (
      <div>
        <PageHeader title="Jouw week" subtitle="Wrapped" icon={<Sparkles className="text-ice-300" />} />
        <div className="card p-6 text-center">
          <p className="text-5xl">🎁</p>
          <p className="mt-2 font-semibold">Jouw persoonlijke weekoverzicht komt op de laatste dag{settings ? ` (${formatDay(settings.trip_end)})` : ''}.</p>
          <p className="mt-1 text-sm text-white/60">Kilometers, punten, de ochtendvraag waar jij het vaakst won, je beste uitspraak en meer.</p>
        </div>
      </div>
    )
  const isGroup = who === 'groep'
  if (!data.data || (!person && !isGroup)) return <Spinner />
  const d = data.data
  const active = participants.filter((p) => p.active)

  const standings = computeStandings(participants, ledger, { today })
  const st = standings.find((s) => s.participant.id === who)
  const mySki = d.ski.filter((s) => s.participant_id === who)
  const km = mySki.reduce((a, s) => a + Number(s.km), 0)
  const vert = mySki.reduce((a, s) => a + s.vertical_m, 0)
  const runs = mySki.reduce((a, s) => a + s.runs, 0)
  const bestDay = [...mySki].sort((a, b) => Number(b.km) - Number(a.km))[0]
  const kmRank = rankBy(active, (p) => d.ski.filter((s) => s.participant_id === p.id).reduce((a, s) => a + Number(s.km), 0)).get(person!)

  const wins = d.results.filter((r) => r.participant_id === who && r.place === 1)
  const catCount = new Map<string, number>()
  wins.forEach((w) => catCount.set(w.category_id, (catCount.get(w.category_id) ?? 0) + 1))
  const favCat = [...catCount.entries()].sort((a, b) => b[1] - a[1])[0]

  const morning = d.mt.filter((r) => r.answer_id === who).sort((a, b) => b.votes - a.votes)[0]
  const quotesBy = d.quotes.filter((x) => x.speaker_id === who).map((x) => ({ x, n: d.qlikes.filter((l) => l.quote_id === x.id).length })).sort((a, b) => b.n - a.n)
  const myPhotos = d.photos.filter((p) => p.participant_id === who)
  const photoLikes = d.plikes.filter((l) => myPhotos.some((p) => p.id === l.photo_id)).length
  const myDrinks = d.drinks.filter((x) => x.participant_id === who)
  const myFalls = d.falls.filter((x) => x.participant_id === who)
  const favDrink = DRINKS.map((x) => ({ ...x, n: myDrinks.filter((y) => y.kind === x.kind).length })).sort((a, b) => b.n - a.n)[0]
  const myFines = d.fines.filter((f) => f.participant_id === who)
  const fineTotal = myFines.reduce((a, f) => a + f.amount_cents, 0)
  const bingoMarks = d.marks.filter((m) => m.participant_id === who).length
  const bingoWin = d.bwins.find((w) => w.participant_id === who && w.kind === 'kaart') ?? d.bwins.find((w) => w.participant_id === who && w.kind === 'rij')
  const dw = d.duels.filter((x) => x.winner_id === who).length
  const dl = d.duels.filter((x) => x.winner_id && x.winner_id !== who && (x.challenger_id === who || x.opponent_id === who)).length
  const challenges = d.subs.filter((s) => s.participant_id === who).length
  const dumbCount = d.dumb.filter((x) => x.participant_id === who).length

  const stats: Stat[] = [
    { emoji: (st && st.points > 0 && medalFor(st.rank)) || '🏁', title: 'Eindklassement', big: st && st.points > 0 ? `#${st.rank}` : '–', sub: `${st?.points ?? 0} punten`, color: 'from-orange-500 to-gold' },
    { emoji: '⛷️', title: 'Op de latten', big: `${num(km, 0)} km`, sub: `${num(vert)} hoogtemeters · ${runs} afdalingen${kmRank && km > 0 ? ` · #${kmRank} van de groep` : ''}`, color: 'from-ice-400 to-blue-600' },
    ...(bestDay ? [{ emoji: '🔥', title: 'Beste skidag', big: `${num(Number(bestDay.km), 1)} km`, sub: formatDay(bestDay.day), color: 'from-blue-600 to-indigo-700' }] : []),
    ...(wins.length ? [{ emoji: '🏅', title: 'Stemrondes gewonnen', big: `${wins.length}×`, sub: favCat ? `Vaakst: ${d.cats.get(favCat[0])?.emoji} ${d.cats.get(favCat[0])?.name}` : undefined, color: 'from-gold to-orange-500' }] : []),
    ...(morning ? [{ emoji: '☀️', title: 'Jouw ochtendvraag', big: d.mq.get(morning.question_id)?.question ?? '', sub: `${morning.votes}× op jou gestemd`, color: 'from-gold to-orange-600' }] : []),
    ...(quotesBy[0] ? [{ emoji: '💬', title: 'Jouw beste uitspraak', big: `“${quotesBy[0].x.quote}”`, sub: `❤ ${quotesBy[0].n} · ${quotesBy.length} uitspraken in het boekje`, color: 'from-indigo-600 to-purple-700' }] : []),
    ...(myPhotos.length ? [{ emoji: '📸', title: "Foto's", big: `${myPhotos.length}`, sub: `${photoLikes} likes ontvangen`, color: 'from-pink-500 to-orange-500' }] : []),
    ...(myFalls.length ? [{ emoji: '🤸', title: 'Gevallen', big: `${myFalls.length}×`, sub: `waarvan ${myFalls.filter((x) => x.kind === 'spectaculair').length} spectaculair 💥`, color: 'from-sky-500 to-indigo-700' }] : []),
    ...(myDrinks.length ? [{ emoji: favDrink.emoji, title: 'Drankjes', big: `${myDrinks.length}`, sub: `Favoriet: ${favDrink.label.toLowerCase()} (${favDrink.n}×)`, color: 'from-amber-500 to-orange-700' }] : []),
    ...(bingoMarks ? [{ emoji: '🎱', title: 'Bingo', big: `${bingoMarks}/16`, sub: bingoWin ? (bingoWin.kind === 'kaart' ? 'Volle kaart!' : 'Bingo gehaald!') : 'Net geen bingo', color: 'from-emerald-500 to-teal-700' }] : []),
    ...(dw + dl ? [{ emoji: '⚔️', title: 'Duels', big: `${dw}W – ${dl}V`, color: 'from-red-500 to-orange-600' }] : []),
    ...(challenges ? [{ emoji: '🎯', title: 'Opdrachten gehaald', big: `${challenges}`, color: 'from-teal-500 to-ice-400' }] : []),
    ...(fineTotal ? [{ emoji: '💸', title: 'Boetes', big: euro(fineTotal), sub: `${myFines.length} boete${myFines.length === 1 ? '' : 's'}`, color: 'from-slate-500 to-slate-700' }] : []),
    ...(dumbCount ? [{ emoji: '🤦', title: 'Op de domme-dingenlijst', big: `${dumbCount}×`, color: 'from-rose-500 to-red-700' }] : []),
  ]

  // ---- De hele groep ----
  const nameOf = (id?: string | null) => (id ? byId.get(id)?.name ?? '?' : '?')
  const topBy = (f: (pid: string) => number) => {
    const r = active.map((p) => ({ p, v: f(p.id) })).sort((a, b) => b.v - a.v)[0]
    return r && r.v > 0 ? r : null
  }
  const gKm = d.ski.reduce((a, s) => a + Number(s.km), 0)
  const gVert = d.ski.reduce((a, s) => a + s.vertical_m, 0)
  const gRuns = d.ski.reduce((a, s) => a + s.runs, 0)
  const topKm = topBy((id) => d.ski.filter((s) => s.participant_id === id).reduce((a, s) => a + Number(s.km), 0))
  const leader = standings.find((x) => x.rank === 1 && x.points > 0)
  const topQuote = d.quotes.map((x) => ({ x, n: d.qlikes.filter((l) => l.quote_id === x.id).length })).sort((a, b) => b.n - a.n)[0]
  const topPhoto = topBy((id) => d.photos.filter((p) => p.participant_id === id).length)
  const topDrinks = topBy((id) => d.drinks.filter((x) => x.participant_id === id).length)
  const topFalls = topBy((id) => d.falls.filter((x) => x.participant_id === id).length)
  const gFines = d.fines.reduce((a, f) => a + f.amount_cents, 0)
  const topFines = topBy((id) => d.fines.filter((f) => f.participant_id === id).reduce((a, f) => a + f.amount_cents, 0))
  const topDuel = topBy((id) => d.duels.filter((x) => x.winner_id === id).length)
  const firstBingo = d.bwins.find((w) => w.kind === 'rij')
  const firstCard = d.bwins.find((w) => w.kind === 'kaart')
  const topDumb = topBy((id) => d.dumb.filter((x) => x.participant_id === id).length)
  const topChallenges = topBy((id) => d.subs.filter((x) => x.participant_id === id).length)
  const groupStats: Stat[] = [
    ...(leader ? [{ emoji: '🏆', title: 'Winnaar Winter Games', big: leader.participant.name, sub: `${leader.points} punten`, color: 'from-orange-500 to-gold' }] : []),
    { emoji: '⛷️', title: 'Samen op de latten', big: `${num(gKm, 0)} km`, sub: `${num(gVert)} hoogtemeters · ${gRuns} afdalingen`, color: 'from-ice-400 to-blue-600' },
    ...(topKm ? [{ emoji: '🚀', title: 'Kilometerkoning', big: topKm.p.name, sub: `${num(topKm.v, 0)} km`, color: 'from-blue-600 to-indigo-700' }] : []),
    ...(topQuote && topQuote.n > 0 ? [{ emoji: '💬', title: 'Uitspraak van de week', big: `“${topQuote.x.quote}”`, sub: `${nameOf(topQuote.x.speaker_id)} · ❤ ${topQuote.n}`, color: 'from-indigo-600 to-purple-700' }] : []),
    ...(d.photos.length ? [{ emoji: '📸', title: "Foto's", big: `${d.photos.length}`, sub: topPhoto ? `Meeste foto's: ${topPhoto.p.name} (${topPhoto.v})` : undefined, color: 'from-pink-500 to-orange-500' }] : []),
    ...(d.falls.length ? [{ emoji: '🤸', title: 'Vallen', big: `${d.falls.length}`, sub: topFalls ? `Valkoning(in): ${topFalls.p.name} (${topFalls.v})` : undefined, color: 'from-sky-500 to-indigo-700' }] : []),
    ...(d.drinks.length ? [{ emoji: '🍻', title: 'Drankjes', big: `${d.drinks.length}`, sub: topDrinks ? `Drankkoning(in): ${topDrinks.p.name} (${topDrinks.v})` : undefined, color: 'from-amber-500 to-orange-700' }] : []),
    ...(d.duels.length ? [{ emoji: '⚔️', title: 'Duels', big: `${d.duels.length}`, sub: topDuel ? `Duelkampioen: ${topDuel.p.name} (${topDuel.v} gewonnen)` : undefined, color: 'from-red-500 to-orange-600' }] : []),
    ...(firstBingo ? [{ emoji: '🎱', title: 'Eerste bingo', big: nameOf(firstBingo.participant_id), sub: firstCard ? `Eerste volle kaart: ${nameOf(firstCard.participant_id)}` : undefined, color: 'from-emerald-500 to-teal-700' }] : []),
    ...(topChallenges ? [{ emoji: '🎯', title: 'Opdrachtenkoning(in)', big: topChallenges.p.name, sub: `${topChallenges.v} opdrachten gehaald`, color: 'from-teal-500 to-ice-400' }] : []),
    ...(gFines ? [{ emoji: '💸', title: 'Boetepot', big: euro(gFines), sub: topFines ? `Grootste bijdrage: ${topFines.p.name}` : undefined, color: 'from-slate-500 to-slate-700' }] : []),
    ...(topDumb ? [{ emoji: '🤦', title: 'Vaakst op de domme-dingenlijst', big: topDumb.p.name, sub: `${topDumb.v}×`, color: 'from-rose-500 to-red-700' }] : []),
  ]
  const shown = isGroup ? groupStats : stats
  const title = isGroup ? 'De week van de groep' : who === meId ? 'Jouw week' : `De week van ${person!.name}`

  async function share() {
    try {
      const label = isGroup ? 'De groep' : person!.name
      const blob = await renderCard(label, shown, isGroup ? 'Onze week in cijfers' : undefined)
      const file = new File([blob], `winter-games-${label.toLowerCase().replace(/\s+/g, '-')}.png`, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Mijn Winter Games 2027' })
      else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = file.name
        a.click()
        toast('Afbeelding gedownload')
      }
    } catch {
      /* geannuleerd */
    }
  }

  return (
    <div>
      <PageHeader title={title} subtitle="Winter Games Wrapped" icon={<Sparkles className="text-ice-300" />} right={<button className="btn-primary btn-sm" onClick={share}><Share2 size={16} /> Delen</button>} />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        <button onClick={() => setWho('groep')} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-xl ${isGroup ? 'bg-orange-500' : 'bg-white/10'}`} aria-label="De hele groep">👥</button>
        {active.map((p) => (
          <button key={p.id} onClick={() => setWho(p.id)} className={`shrink-0 rounded-full p-0.5 ${who === p.id ? 'bg-orange-500' : ''}`} aria-label={p.name}><Avatar p={p} size={40} /></button>
        ))}
      </div>
      <div className="mb-4 flex flex-col items-center text-center">
        {isGroup ? <div className="grid h-24 w-24 place-items-center rounded-full bg-white/10 text-5xl">👥</div> : <Avatar p={person} size={96} ring="gold" />}
        <p className="h-display mt-2 text-3xl">{isGroup ? `Alle ${active.length} deelnemers` : person!.name}</p>
        <p className="text-sm text-white/60">Mayrhofen Winter Games 2027</p>
      </div>
      <div className="grid gap-3">
        {shown.map((s, i) => (
          <div key={s.title} className={`animate-pop rounded-3xl bg-gradient-to-br ${s.color} p-5 shadow-lg`} style={{ animationDelay: `${i * 80}ms` }}>
            <p className="text-sm font-semibold text-white/85">{s.emoji} {s.title}</p>
            <p className={`h-display mt-1 leading-tight ${s.big.length > 30 ? 'text-xl' : 'text-4xl'}`}>{s.big}</p>
            {s.sub && <p className="mt-1 text-sm text-white/85">{s.sub}</p>}
          </div>
        ))}
      </div>
      <Link to="/finale" className="btn-ghost mt-5 w-full">Naar de Awardshow</Link>
    </div>
  )
}

/** Tekent een deelbare afbeelding (1080x1920) met de belangrijkste cijfers. */
async function renderCard(name: string, stats: Stat[], subtitle = 'Mijn week in cijfers'): Promise<Blob> {
  const W = 1080, H = 1920
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const bg = g.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b2350')
  bg.addColorStop(1, '#040b1c')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#9dd7f2'
  g.font = '700 38px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText('MAYRHOFEN WINTER GAMES 2027', W / 2, 150)
  g.fillStyle = '#ffffff'
  g.font = '900 120px system-ui, sans-serif'
  g.fillText(name, W / 2, 290)
  g.fillStyle = '#ff7a1a'
  g.font = '700 44px system-ui, sans-serif'
  g.fillText(subtitle, W / 2, 360)
  g.textAlign = 'left'
  let y = 450
  for (const s of stats.slice(0, 8)) {
    g.fillStyle = 'rgba(255,255,255,0.08)'
    g.beginPath()
    g.roundRect(80, y, W - 160, 170, 36)
    g.fill()
    g.fillStyle = '#9dd7f2'
    g.font = '600 34px system-ui, sans-serif'
    g.fillText(`${s.emoji}  ${s.title}`, 120, y + 55)
    g.fillStyle = '#ffffff'
    let big = s.big
    g.font = `900 ${big.length > 24 ? 40 : 64}px system-ui, sans-serif`
    while (g.measureText(big).width > W - 240 && big.length > 4) big = big.slice(0, -2)
    if (big !== s.big) big = big.slice(0, -1) + '…'
    g.fillText(big, 120, y + 130)
    y += 190
  }
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'))
}
