import { useEffect, useState } from 'react'
import confetti from 'canvas-confetti'
import { Grid3x3 } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { BingoCard, BingoItem, BingoMark, BingoWin } from '../lib/types'
import { Avatar, ErrorBox, Modal, PageHeader, Spinner, Tabs, medalFor, toast } from '../components/ui'
import { formatDay, formatTime } from '../lib/time'

const LINES = [
  [0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15],
  [0, 4, 8, 12], [1, 5, 9, 13], [2, 6, 10, 14], [3, 7, 11, 15],
  [0, 5, 10, 15], [3, 6, 9, 12],
]

function lineCells(items: string[], marked: Set<string>) {
  const cells = new Set<number>()
  for (const l of LINES) if (l.every((i) => marked.has(items[i]))) l.forEach((i) => cells.add(i))
  return cells
}

export default function Bingo() {
  const { meId, me, participants, byId, settings, today } = useApp()
  const [tab, setTab] = useState<'kaart' | 'stand'>('kaart')
  const [myCard, setMyCard] = useState<string[] | null>(null)
  const [cardError, setCardError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [view, setView] = useState<string | null>(null)

  const data = useLive(['bingo_items', 'bingo_cards', 'bingo_marks', 'bingo_wins'], async () => {
    const [items, cards, marks, wins] = await Promise.all([
      q(supabase.from('bingo_items').select('*')),
      q(supabase.from('bingo_cards').select('participant_id,items')),
      q(supabase.from('bingo_marks').select('*')),
      q(supabase.from('bingo_wins').select('*').order('achieved_at')),
    ])
    return { items: new Map((items as BingoItem[]).map((i) => [i.id, i])), cards: cards as BingoCard[], marks: marks as BingoMark[], wins: wins as BingoWin[] }
  })

  useEffect(() => {
    rpc<string[]>('my_bingo_card').then(setMyCard).catch((e) => setCardError(errMsg(e)))
  }, [])

  if (!data.data) return <Spinner />
  const d = data.data
  const running = !!settings && today >= settings.trip_start && today <= settings.trip_end
  const canMark = running || !!me?.is_admin
  const marksOf = (pid: string) => new Set(d.marks.filter((m) => m.participant_id === pid).map((m) => m.item_id))
  const card = myCard ?? d.cards.find((c) => c.participant_id === meId)?.items ?? null
  const mine = marksOf(meId ?? '')

  async function toggle(id: string) {
    if (!canMark) return toast(`Afstrepen kan vanaf ${settings ? formatDay(settings.trip_start) : 'de eerste vakantiedag'}.`, 'err')
    setBusy(id)
    try {
      const r = await rpc<{ marked: boolean; line?: boolean; full?: boolean }>('toggle_bingo', { p_item: id })
      const hadLine = d.wins.some((w) => w.participant_id === meId && w.kind === 'rij')
      const hadFull = d.wins.some((w) => w.participant_id === meId && w.kind === 'kaart')
      if (r.full && !hadFull) {
        confetti({ particleCount: 200, spread: 100, origin: { y: 0.5 } })
        toast('VOLLE KAART! 🎉')
      } else if (r.line && !hadLine) {
        confetti({ particleCount: 120, spread: 80, origin: { y: 0.5 } })
        toast('BINGO! Volle rij 🎱')
      }
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(null)
    }
  }

  const winsBy = (kind: 'rij' | 'kaart') => d.wins.filter((w) => w.kind === kind)
  const ranking = participants
    .filter((p) => p.active)
    .map((p) => ({ p, n: marksOf(p.id).size, hasCard: d.cards.some((c) => c.participant_id === p.id), rij: d.wins.find((w) => w.participant_id === p.id && w.kind === 'rij'), kaart: d.wins.find((w) => w.participant_id === p.id && w.kind === 'kaart') }))
    .sort((a, b) => Number(!!b.kaart) - Number(!!a.kaart) || Number(!!b.rij) - Number(!!a.rij) || b.n - a.n)
  const viewCard = view ? d.cards.find((c) => c.participant_id === view) : null

  return (
    <div>
      <PageHeader title="Mijn bingo kaart" subtitle="Streep af wat je ziet gebeuren" icon={<Grid3x3 className="text-ice-300" />} />
      <Tabs value={tab} onChange={setTab} options={[{ value: 'kaart', label: 'Mijn kaart' }, { value: 'stand', label: 'Stand' }]} />

      {tab === 'kaart' && (
        <>
          {cardError && <ErrorBox error={cardError} />}
          <div className="mb-3 rounded-2xl bg-orange-500/10 p-3 text-sm text-white/80">
            <p className="mb-1 font-semibold text-white">Hoe werkt het? 👀</p>
            <p>Dit is een <b>zien-gebeuren-bingo</b>: je hoeft de dingen niet zelf te doen. Zie je iets van jouw kaart gebeuren bij iemand uit de groep (of bij jezelf)? Tik op het vakje om het af te strepen.</p>
            <p className="mt-1">Iedereen heeft een eigen kaart met 16 van de 30 mogelijke vakjes, dus jouw kaart is anders dan die van de rest.</p>
          </div>
          {!running && <p className="mb-3 rounded-2xl bg-white/5 p-3 text-sm text-white/70">Dit is jouw persoonlijke kaart. Afstrepen kan tijdens de vakantie{settings ? ` (${formatDay(settings.trip_start)} t/m ${formatDay(settings.trip_end)})` : ''}.{me?.is_admin && ' Als beheerder kun je nu al testen.'}</p>}
          {card && <BingoGrid items={card} lookup={d.items} marked={mine} onTap={toggle} busy={busy} />}
          <div className="card mt-4 p-4 text-sm text-white/70">
            <p className="mb-1 font-semibold text-white">Punten</p>
            <p>Volle rij (horizontaal, verticaal of diagonaal): de eerste krijgt <b className="text-orange-400">5</b>, de tweede 3 en de derde 1 punt.</p>
            <p className="mt-1">Volle kaart: <b className="text-orange-400">10</b>, 6 en 3 punten.</p>
            <p className="mt-1 text-white/50">Iedereen ziet wat jij afstreept, dus niet valsspelen 😉</p>
          </div>
        </>
      )}

      {tab === 'stand' && (
        <>
          {(winsBy('rij').length > 0 || winsBy('kaart').length > 0) && (
            <div className="card mb-3 p-4">
              {(['kaart', 'rij'] as const).map((k) =>
                winsBy(k).length ? (
                  <div key={k} className="mb-2 last:mb-0">
                    <p className="mb-1 text-xs font-bold uppercase tracking-wider text-ice-300">{k === 'kaart' ? 'Volle kaart' : 'Volle rij'}</p>
                    {winsBy(k).slice(0, 3).map((w, i) => (
                      <p key={w.participant_id} className="flex items-center gap-2 text-sm">{medalFor(i + 1)} <Avatar p={byId.get(w.participant_id)} size={22} /> {byId.get(w.participant_id)?.name} <span className="ml-auto text-xs text-white/40">{formatDay(w.achieved_at.slice(0, 10))} {formatTime(w.achieved_at)}</span></p>
                    ))}
                  </div>
                ) : null,
              )}
            </div>
          )}
          <div className="card divide-y divide-white/5">
            {ranking.map(({ p, n, hasCard, rij, kaart }) => (
              <button key={p.id} disabled={!hasCard} onClick={() => setView(p.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <Avatar p={p} size={34} />
                <span className="flex-1 font-semibold">{p.name}</span>
                {kaart && <span className="chip bg-gold/20 text-gold">Volle kaart</span>}
                {!kaart && rij && <span className="chip bg-orange-500/20 text-orange-300">Bingo</span>}
                <span className="w-14 text-right text-sm text-white/60">{hasCard ? `${n}/16` : 'geen kaart'}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {viewCard && (
        <Modal open onClose={() => setView(null)} title={`Kaart van ${byId.get(viewCard.participant_id)?.name}`}>
          <BingoGrid items={viewCard.items} lookup={d.items} marked={marksOf(viewCard.participant_id)} />
        </Modal>
      )}
    </div>
  )
}

function BingoGrid({ items, lookup, marked, onTap, busy }: { items: string[]; lookup: Map<string, BingoItem>; marked: Set<string>; onTap?: (id: string) => void; busy?: string | null }) {
  const inLine = lineCells(items, marked)
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {items.map((id, i) => {
        const on = marked.has(id)
        return (
          <button
            key={id}
            disabled={!onTap || busy === id}
            onClick={() => onTap?.(id)}
            className={`relative flex aspect-square items-center justify-center rounded-2xl p-1.5 text-center text-[11px] font-semibold leading-tight transition active:scale-95 ${
              inLine.has(i) ? 'bg-gradient-to-br from-gold to-orange-500 text-navy-900' : on ? 'bg-orange-500 text-white' : 'border border-white/10 bg-white/5 text-white/85'
            }`}
          >
            {lookup.get(id)?.text ?? '?'}
            {on && <span className="absolute right-1 top-0.5 text-xs">✓</span>}
          </button>
        )
      })}
    </div>
  )
}
