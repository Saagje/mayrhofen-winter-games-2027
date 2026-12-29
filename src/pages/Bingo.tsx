import { useEffect, useRef, useState } from 'react'
import confetti from 'canvas-confetti'
import { Grid3x3 } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { BingoCard, BingoItem, BingoMark, BingoWin } from '../lib/types'
import { Avatar, ErrorBox, Modal, PageHeader, Spinner, Tabs, medalFor, toast } from '../components/ui'
import { formatDay, formatTime } from '../lib/time'
import { uploadPhoto } from '../lib/uploadPhoto'
import { useSignedUrls } from '../hooks/useSignedUrls'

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
  const [proof, setProof] = useState<{ pid: string; item: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pending = useRef<string | null>(null)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const [wiping, setWiping] = useState(false)

  const data = useLive(['bingo_items', 'bingo_cards', 'bingo_marks', 'bingo_wins'], async () => {
    const [items, cards, marks, wins] = await Promise.all([
      q(supabase.from('bingo_items').select('*')),
      q(supabase.from('bingo_cards').select('participant_id,items')),
      q(supabase.from('bingo_marks').select('*')),
      q(supabase.from('bingo_wins').select('*').order('achieved_at')),
    ])
    const ids = (marks as BingoMark[]).map((m) => m.photo_id).filter(Boolean) as string[]
    const photos = ids.length ? ((await q(supabase.from('photos').select('id,path,thumb_path').in('id', ids))) as { id: string; path: string; thumb_path: string }[]) : []
    return { items: new Map((items as BingoItem[]).map((i) => [i.id, i])), cards: cards as BingoCard[], marks: marks as BingoMark[], wins: wins as BingoWin[], photos: new Map(photos.map((p) => [p.id, p])) }
  })

  useEffect(() => {
    rpc<string[]>('my_bingo_card').then(setMyCard).catch((e) => setCardError(errMsg(e)))
  }, [])

  const thumbs = useSignedUrls(data.data ? [...data.data.photos.values()].flatMap((p) => [p.thumb_path, p.path]) : [])
  if (!data.data) return <Spinner />
  const d = data.data
  const running = !!settings && today >= settings.trip_start && today <= settings.trip_end
  const canMark = running || !!me?.is_admin || !!settings?.bingo_open
  const marksOf = (pid: string) => new Set(d.marks.filter((m) => m.participant_id === pid).map((m) => m.item_id))
  const card = myCard ?? d.cards.find((c) => c.participant_id === meId)?.items ?? null
  const mine = marksOf(meId ?? '')

  const photoOf = (pid: string, item: string) => {
    const m = d.marks.find((x) => x.participant_id === pid && x.item_id === item)
    return m?.photo_id ? d.photos.get(m.photo_id) ?? null : null
  }
  const thumbsFor = (pid: string) => {
    const out = new Map<string, string>()
    d.marks.filter((m) => m.participant_id === pid && m.photo_id).forEach((m) => {
      const p = d.photos.get(m.photo_id!)
      if (p && thumbs[p.thumb_path]) out.set(m.item_id, thumbs[p.thumb_path])
    })
    return out
  }

  // Tik op een open vakje: camera gaat open, foto is het bewijs. Tik op een afgestreept vakje: bewijs bekijken.
  function tap(id: string) {
    if (mine.has(id)) return setProof({ pid: meId!, item: id })
    if (!canMark) return toast(`Afstrepen kan vanaf ${settings ? formatDay(settings.trip_start) : 'de eerste vakantiedag'}.`, 'err')
    pending.current = id
    fileRef.current?.click()
  }
  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    const id = pending.current
    if (!file || !id || !meId) return
    setBusy(id)
    try {
      const photoId = await uploadPhoto(file, meId, today, `🎱 Bingo: ${d.items.get(id)?.text ?? ''}`)
      await toggle(id, photoId)
    } catch (err) {
      toast(errMsg(err), 'err')
      setBusy(null)
    }
  }

  async function setOpen(open: boolean) {
    const r = await supabase.from('settings').update({ bingo_open: open }).eq('id', 1)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast(open ? 'Bingo staat open voor iedereen' : 'Bingo is weer dicht tot de vakantie')
  }
  async function wipe() {
    setWiping(true)
    try {
      const ids = new Set(d.marks.map((m) => m.photo_id).filter(Boolean) as string[])
      const extra = (await q(supabase.from('photos').select('id,path,thumb_path').like('caption', '🎱 Bingo:%'))) as { id: string; path: string; thumb_path: string }[]
      const all = new Map([...d.photos.values(), ...extra].map((p) => [p.id, p]))
      ids.forEach((id) => all.has(id) || all.set(id, { id, path: '', thumb_path: '' }))
      const files = [...all.values()].flatMap((p) => [p.path, p.thumb_path]).filter(Boolean)
      if (files.length) await supabase.storage.from('photos').remove(files)
      if (all.size) {
        const r = await supabase.from('photos').delete().in('id', [...all.keys()])
        if (r.error) throw r.error
      }
      const res = await rpc<{ marks: number; wins: number }>('admin_reset_bingo', { p_photos: [...all.keys()] })
      toast(`Bingo gewist: ${res.marks} vakjes, ${all.size} foto's. Weer dicht tot de vakantie.`)
      setConfirmWipe(false)
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setWiping(false)
    }
  }

  async function toggle(id: string, photoId?: string) {
    setBusy(id)
    try {
      const r = await rpc<{ marked: boolean; line?: boolean; full?: boolean }>('toggle_bingo', { p_item: id, ...(photoId ? { p_photo: photoId } : {}) })
      if (r.marked) toast('Afgestreept met bewijs 📸')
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
            <p>Dit is een <b>zien-gebeuren-bingo</b>: je hoeft de dingen niet zelf te doen. Zie je iets van jouw kaart gebeuren bij iemand uit de groep (of bij jezelf)? Tik op het vakje: je camera gaat open en je maakt een foto als bewijs. Die foto komt ook bij de foto's.</p>
            <p className="mt-1">Iedereen heeft een eigen kaart met 16 van de 30 mogelijke vakjes, dus jouw kaart is anders dan die van de rest.</p>
          </div>
          {!running && !settings?.bingo_open && <p className="mb-3 rounded-2xl bg-white/5 p-3 text-sm text-white/70">Dit is jouw persoonlijke kaart. Afstrepen kan tijdens de vakantie{settings ? ` (${formatDay(settings.trip_start)} t/m ${formatDay(settings.trip_end)})` : ''}.{me?.is_admin && ' Als beheerder kun je nu al testen.'}</p>}
          {card && <BingoGrid items={card} lookup={d.items} marked={mine} onTap={tap} busy={busy} thumbs={thumbsFor(meId ?? '')} />}
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPhoto} />
          {me?.is_admin && (
            <div className="card mt-4 space-y-2 p-4 text-sm">
              <p className="font-semibold">🛠️ Beheer: testen</p>
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!settings?.bingo_open} onChange={(e) => setOpen(e.target.checked)} /> Afstrepen nu al open voor iedereen</label>
              {!confirmWipe ? (
                <button className="btn w-full bg-white/10" onClick={() => setConfirmWipe(true)}>Bingo-testdata wissen</button>
              ) : (
                <div className="rounded-2xl bg-red-500/10 p-3">
                  <p className="mb-2 text-xs text-white/80">Wist alle afgestreepte vakjes, gewonnen rijen en kaarten (met punten), de bingo-meldingen en alle bewijsfoto's van iedereen. Daarna is de bingo weer dicht tot de vakantie. Dit kan niet ongedaan worden.</p>
                  <div className="flex gap-2"><button className="btn flex-1 bg-red-600 text-white" disabled={wiping} onClick={wipe}>{wiping ? 'Bezig…' : 'Ja, alles wissen'}</button><button className="btn bg-white/10" onClick={() => setConfirmWipe(false)}>Annuleren</button></div>
                </div>
              )}
            </div>
          )}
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
          <BingoGrid items={viewCard.items} lookup={d.items} marked={marksOf(viewCard.participant_id)} thumbs={thumbsFor(viewCard.participant_id)} onTap={(item) => marksOf(viewCard.participant_id).has(item) && setProof({ pid: viewCard.participant_id, item })} />
          <p className="mt-2 text-center text-xs text-white/50">Tik op een afgestreept vakje voor het bewijs.</p>
        </Modal>
      )}
      {proof && (() => {
        const ph = photoOf(proof.pid, proof.item)
        const own = proof.pid === meId
        return (
          <Modal open onClose={() => setProof(null)} title={d.items.get(proof.item)?.text ?? 'Bewijs'}>
            {ph && thumbs[ph.path] ? <img src={thumbs[ph.path]} className="w-full rounded-2xl" alt="Bewijs" /> : <p className="text-sm text-white/60">{ph ? 'Foto laden…' : 'Afgestreept voordat er een bewijsfoto nodig was.'}</p>}
            <p className="mt-2 text-xs text-white/50">{byId.get(proof.pid)?.name}</p>
            {own && <button className="btn mt-3 w-full bg-white/10" onClick={async () => { setProof(null); await toggle(proof.item) }}>Afstreping ongedaan maken</button>}
          </Modal>
        )
      })()}
    </div>
  )
}

function BingoGrid({ items, lookup, marked, onTap, busy, thumbs }: { items: string[]; lookup: Map<string, BingoItem>; marked: Set<string>; onTap?: (id: string) => void; busy?: string | null; thumbs?: Map<string, string> }) {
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
            {on && thumbs?.get(id) && <img src={thumbs.get(id)} alt="" className="absolute inset-0 h-full w-full rounded-2xl object-cover opacity-45" />}
            <span className="relative">{busy === id ? '📸…' : lookup.get(id)?.text ?? '?'}</span>
            {on && <span className="absolute right-1 top-0.5 text-xs">✓</span>}
          </button>
        )
      })}
    </div>
  )
}
