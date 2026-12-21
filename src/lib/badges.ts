import type { BingoWin, ChallengeSub, DumbThing, Drink, Duel, DuoPair, Fine, Participant, Photo, PhotoLike, Quote, SkiStat, WheelSpin } from './types'

export type BadgeData = {
  ski: SkiStat[]; photos: Photo[]; plikes: PhotoLike[]; quotes: Quote[]; drinks: Drink[]; fines: Fine[]; duels: Duel[]
  bwins: BingoWin[]; subs: ChallengeSub[]; duos: DuoPair[]; spins: WheelSpin[]; dumb: DumbThing[]
}
export type Badge = { id: string; emoji: string; name: string; desc: string; goal: number; value: (pid: string) => number; unique?: boolean }

const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0)

export function badgeList(d: BadgeData): Badge[] {
  const ski = (pid: string) => d.ski.filter((s) => s.participant_id === pid)
  const maxDayKm = Math.max(0, ...d.ski.map((s) => Number(s.km)))
  const fineTotal = (pid: string) => sum(d.fines.filter((f) => f.participant_id === pid), (f) => f.amount_cents)
  return [
    { id: 'km100', emoji: '⛷️', name: 'Kilometervreter', desc: '100 km geskied', goal: 100, value: (p) => sum(ski(p), (s) => Number(s.km)) },
    { id: 'everest', emoji: '🏔️', name: 'Mount Everest', desc: '8.848 hoogtemeters', goal: 8848, value: (p) => sum(ski(p), (s) => s.vertical_m) },
    { id: 'runs50', emoji: '🎢', name: 'Pistenbeul', desc: '50 afdalingen', goal: 50, value: (p) => sum(ski(p), (s) => s.runs) },
    { id: 'days5', emoji: '📅', name: 'Elke dag op de latten', desc: '5 skidagen ingevoerd', goal: 5, value: (p) => ski(p).filter((s) => Number(s.km) > 0).length },
    { id: 'dayrecord', emoji: '🔥', name: 'Dagrecord', desc: 'Meeste km op één dag van de hele groep', goal: 1, unique: true, value: (p) => (maxDayKm > 0 && ski(p).some((s) => Number(s.km) === maxDayKm) ? 1 : 0) },
    { id: 'photos20', emoji: '📸', name: 'Paparazzi', desc: "20 foto's geplaatst", goal: 20, value: (p) => d.photos.filter((x) => x.participant_id === p).length },
    { id: 'photogenic', emoji: '🌟', name: 'Fotogeniek', desc: 'Een foto met 5 likes', goal: 5, value: (p) => Math.max(0, ...d.photos.filter((x) => x.participant_id === p).map((x) => d.plikes.filter((l) => l.photo_id === x.id).length)) },
    { id: 'quotes3', emoji: '💬', name: 'Quotemachine', desc: '3 uitspraken van jou in het boekje', goal: 3, value: (p) => d.quotes.filter((q) => q.speaker_id === p).length },
    { id: 'drinks25', emoji: '🍺', name: 'Dorstig', desc: '25 drankjes geteld', goal: 25, value: (p) => d.drinks.filter((x) => x.participant_id === p).length },
    { id: 'fineking', emoji: '💸', name: 'Boetekoning', desc: 'Hoogste boetebedrag van de groep', goal: 1, unique: true, value: (p) => { const m = Math.max(0, ...d.fines.map((f) => fineTotal(f.participant_id))); return m > 0 && fineTotal(p) === m ? 1 : 0 } },
    { id: 'duels3', emoji: '⚔️', name: 'Duelleur', desc: '3 duels gewonnen', goal: 3, value: (p) => d.duels.filter((x) => x.winner_id === p).length },
    { id: 'bingo', emoji: '🎱', name: 'Bingo!', desc: 'Een volle rij op je bingokaart', goal: 1, value: (p) => (d.bwins.some((w) => w.participant_id === p) ? 1 : 0) },
    { id: 'tasks5', emoji: '🎯', name: 'Opdrachtjager', desc: '5 dagopdrachten gehaald', goal: 5, value: (p) => d.subs.filter((s) => s.participant_id === p && s.status === 'goedgekeurd').length },
    { id: 'duo3', emoji: '👯', name: 'Teamplayer', desc: '3 duo-opdrachten gehaald', goal: 3, value: (p) => d.duos.filter((x) => x.status === 'goedgekeurd' && [x.a_id, x.b_id, x.c_id].includes(p)).length },
    { id: 'wheel5', emoji: '🎡', name: 'Waaghals', desc: '5 keer aan het rad gedraaid', goal: 5, value: (p) => d.spins.filter((s) => s.spinner_id === p).length },
    { id: 'dumb3', emoji: '🤦', name: 'Brokkenpiloot', desc: '3 keer op de domme-dingenlijst', goal: 3, value: (p) => d.dumb.filter((x) => x.participant_id === p).length },
  ]
}

export function earned(badges: Badge[], p: Participant) {
  return badges.filter((b) => b.value(p.id) >= b.goal)
}
