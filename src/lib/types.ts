export type Participant = {
  id: string
  slot: number
  name: string
  nickname: string | null
  bio: string | null
  avatar_path: string | null
  is_admin: boolean
  active: boolean
}

export type Settings = {
  id: number
  trip_name: string
  trip_start: string
  trip_end: string
  finale_active: boolean
  announcement: string | null
  morning_deadline: string
  dumb_voting: 'dicht' | 'open' | 'gesloten' | 'gepubliceerd'
}

export type SkiStat = {
  id: string
  participant_id: string
  day: string
  km: number
  runs: number
  vertical_m: number
  lifts: number
  ski_minutes: number
  routes: string | null
  max_speed: number | null
  source: string
  updated_at: string
}

export type VoteCategory = { id: string; slug: string; name: string; emoji: string; description: string | null; active: boolean; sort: number }
export type RoundStatus = 'concept' | 'open' | 'gesloten' | 'gepubliceerd'
export type VoteRound = { id: string; day: string; title: string; status: RoundStatus; opened_at: string | null; closed_at: string | null; published_at: string | null; created_at: string }
export type RoundCategory = { round_id: string; category_id: string }
export type VoteProgress = { round_id: string; category_id: string; voters: number }
export type RoundResult = { round_id: string; category_id: string; participant_id: string; votes: number; place: number; points: number }

export type Question = { id: string; question: string; sort: number; deadline: string; status: 'open' | 'gesloten' | 'beoordeeld'; correct_ids: string[]; points: number; graded_at: string | null }
export type Prediction = { id: string; question_id: string; participant_id: string; answer_id: string; updated_at: string }

export type LedgerRow = { participant_id: string; source: 'stemmen' | 'voorspellingen' | 'ski' | 'bonus' | 'award' | 'bingo' | 'opdrachten' | 'duels'; points: number; day: string; label: string }
export type Bonus = { id: string; participant_id: string; points: number; reason: string; day: string; created_at: string }
export type Award = { id: string; participant_id: string; title: string; emoji: string; description: string | null; points: number; day: string }

export type Photo = { id: string; participant_id: string; path: string; thumb_path: string; width: number | null; height: number | null; caption: string | null; day: string; created_at: string }
export type PhotoLike = { photo_id: string; participant_id: string }
export type PhotoComment = { id: string; photo_id: string; participant_id: string; body: string; created_at: string }
export type PhotoOfDay = { day: string; photo_id: string }

export type Expense = { id: string; description: string; amount_cents: number; paid_by: string; created_by: string | null; day: string; created_at: string }
export type ExpenseShare = { expense_id: string; participant_id: string; share_cents: number }

export type Activity = { id: number; created_at: string; participant_id: string | null; kind: string; message: string; link: string | null }
export type AuditRow = { id: number; created_at: string; actor_id: string | null; action: string; table_name: string | null; record_id: string | null; details: unknown }

export type MorningQuestion = { id: string; question: string; sort: number; active: boolean }
export type Quote = { id: string; quote: string; speaker_id: string | null; context: string | null; added_by: string; day: string; created_at: string }
export type QuoteLike = { quote_id: string; participant_id: string }
export type DumbThing = { id: string; description: string; participant_id: string | null; added_by: string; day: string; created_at: string }

export type BingoItem = { id: string; text: string; active: boolean }
export type BingoCard = { participant_id: string; items: string[] }
export type BingoMark = { participant_id: string; item_id: string; marked_at: string }
export type BingoWin = { participant_id: string; kind: 'rij' | 'kaart'; achieved_at: string }
export type Challenge = { id: string; day: string; title: string; description: string | null; points: number }
export type ChallengeSub = { id: string; challenge_id: string; participant_id: string; photo_id: string | null; note: string | null; status: 'ingediend' | 'goedgekeurd' | 'afgekeurd'; created_at: string }
export type Duel = { id: string; challenger_id: string; opponent_id: string; title: string; stake: number; status: 'voorgesteld' | 'geaccepteerd' | 'geweigerd' | 'afgerond' | 'geannuleerd'; winner_id: string | null; created_at: string; resolved_at: string | null }
export type DuelVote = { duel_id: string; voter_id: string; pick_id: string }
export type DrinkKind = 'bier' | 'wijn' | 'shot' | 'cocktail' | 'overig'
export type Drink = { id: string; participant_id: string; kind: DrinkKind; night: string; created_at: string }
export type FineType = { id: string; name: string; emoji: string; amount_cents: number; active: boolean; sort: number }
export type Fine = { id: string; participant_id: string; reason: string; amount_cents: number; created_by: string | null; paid: boolean; day: string; created_at: string }
