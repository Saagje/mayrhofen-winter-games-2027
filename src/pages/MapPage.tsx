import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Map as MapIcon, MapPin, Navigation, Heart, Trash2, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { LiveLocation, MapSpot, SpotKind, SpotLike } from '../lib/types'
import { Avatar, Modal, PageHeader, Spinner, toast, useConfirm } from '../components/ui'
import { timeAgo } from '../lib/time'

const CENTER: [number, number] = [47.168, 11.85]
export const SPOT_KINDS: { kind: SpotKind; emoji: string; label: string }[] = [
  { kind: 'hut', emoji: '🛖', label: 'Hut / restaurant' },
  { kind: 'piste', emoji: '⛷️', label: 'Favoriete piste' },
  { kind: 'bar', emoji: '🍻', label: 'Après-ski / bar' },
  { kind: 'verzamelpunt', emoji: '📍', label: 'Verzamelpunt' },
  { kind: 'overig', emoji: '⭐', label: 'Overig' },
]
const kindEmoji = (k: string) => SPOT_KINDS.find((x) => x.kind === k)?.emoji ?? '⭐'
const COLORS = ['#ff7a1a', '#3aa8dd', '#f6c544', '#22c55e', '#a855f7', '#ef4444', '#14b8a6', '#ec4899', '#eab308', '#6366f1', '#84cc16', '#f97316']

export default function MapPage() {
  const { meId, me, byId, participants } = useApp()
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const [addMode, setAddMode] = useState(false)
  const addRef = useRef(false)
  addRef.current = addMode
  const [newAt, setNewAt] = useState<[number, number] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [sharing, setSharing] = useState<number | null>(null) // minuten
  const [shareOpen, setShareOpen] = useState(false)
  const watch = useRef<number | null>(null)
  const lastSent = useRef(0)
  const confirm = useConfirm()

  const data = useLive(['live_locations', 'map_spots', 'spot_likes'], async () => {
    const [loc, spots, likes] = await Promise.all([q(supabase.from('live_locations').select('*')), q(supabase.from('map_spots').select('*')), q(supabase.from('spot_likes').select('*'))])
    return { loc: loc as LiveLocation[], spots: spots as MapSpot[], likes: likes as SpotLike[] }
  })

  // Kaart opzetten
  useEffect(() => {
    if (!el.current || map.current) return
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView(CENTER, 13)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(m)
    L.tileLayer('https://tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png', { maxZoom: 18, attribution: 'Pistes © OpenSnowMap' }).addTo(m)
    L.control.zoom({ position: 'bottomright' }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => {
      if (addRef.current) {
        setNewAt([e.latlng.lat, e.latlng.lng])
        setAddMode(false)
      } else setSelected(null)
    })
    map.current = m
    return () => {
      m.remove()
      map.current = null
    }
  }, [])

  // Markers tekenen
  useEffect(() => {
    const g = layer.current
    if (!g || !data.data) return
    g.clearLayers()
    for (const s of data.data.spots) {
      const icon = L.divIcon({ className: '', html: `<div style="font-size:26px;line-height:1;filter:drop-shadow(0 2px 3px rgba(0,0,0,.6))">${kindEmoji(s.kind)}</div>`, iconSize: [28, 28], iconAnchor: [14, 26] })
      L.marker([s.lat, s.lng], { icon }).addTo(g).on('click', (e) => { L.DomEvent.stopPropagation(e); setSelected(s.id) })
    }
    for (const l of data.data.loc) {
      const p = byId.get(l.participant_id)
      if (!p) continue
      const color = COLORS[(p.slot - 1) % COLORS.length]
      const icon = L.divIcon({ className: '', html: `<div style="width:34px;height:34px;border-radius:50%;background:${color};border:3px solid #fff;display:grid;place-items:center;font-weight:800;color:#fff;font-size:15px;box-shadow:0 2px 6px rgba(0,0,0,.5)">${p.name[0]}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] })
      L.marker([l.lat, l.lng], { icon, zIndexOffset: 1000 }).addTo(g).bindTooltip(`${p.name} · ${timeAgo(l.updated_at)}`, { direction: 'top', offset: [0, -16] })
    }
  }, [data.data, byId])

  // Eigen deelstatus: alleen op het toestel waar het delen is gestart wordt de locatie gevolgd.
  const mineShared = data.data?.loc.find((l) => l.participant_id === meId)
  useEffect(() => {
    const until = Number(localStorage.getItem('mwg-share-until') ?? 0)
    if (mineShared && until > Date.now() && watch.current === null && sharing === null) setSharing(Math.max(5, Math.round((until - Date.now()) / 60000)))
  }, [mineShared, sharing])

  // Locatie bijwerken zolang er gedeeld wordt en de app open is
  useEffect(() => {
    if (sharing === null || !navigator.geolocation) return
    watch.current = navigator.geolocation.watchPosition(
      async (pos) => {
        if (Date.now() - lastSent.current < 30_000) return
        lastSent.current = Date.now()
        try {
          await rpc('share_location', { p_lat: pos.coords.latitude, p_lng: pos.coords.longitude, p_accuracy: Math.round(pos.coords.accuracy), p_minutes: sharing })
        } catch (e) {
          toast(errMsg(e), 'err')
        }
      },
      () => toast('Locatie niet beschikbaar. Geef de app toestemming in je instellingen.', 'err'),
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    )
    return () => {
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
      watch.current = null
    }
  }, [sharing])

  function startShare(min: number) {
    localStorage.setItem('mwg-share-until', String(Date.now() + min * 60000))
    lastSent.current = 0
    setSharing(min)
    setShareOpen(false)
    toast(`Je locatie wordt ${min >= 60 ? `${min / 60} uur` : `${min} min`} gedeeld 📍`)
  }
  async function stopShare() {
    localStorage.removeItem('mwg-share-until')
    setSharing(null)
    await supabase.rpc('stop_location')
    toast('Locatie delen gestopt')
    data.reload()
  }
  function locateMe() {
    navigator.geolocation?.getCurrentPosition((p) => map.current?.setView([p.coords.latitude, p.coords.longitude], 15), () => toast('Locatie niet beschikbaar', 'err'))
  }

  const spot = data.data?.spots.find((s) => s.id === selected)
  const likesOf = (id: string) => data.data?.likes.filter((l) => l.spot_id === id) ?? []
  async function toggleLike(id: string) {
    const mine = likesOf(id).some((l) => l.participant_id === meId)
    const r = mine ? await supabase.from('spot_likes').delete().match({ spot_id: id, participant_id: meId }) : await supabase.from('spot_likes').insert({ spot_id: id, participant_id: meId })
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function removeSpot(s: MapSpot) {
    if (!(await confirm.ask(`“${s.name}” van de kaart halen?`))) return
    const r = await supabase.from('map_spots').delete().eq('id', s.id)
    if (r.error) toast(errMsg(r.error), 'err')
    setSelected(null)
    data.reload()
  }
  const sharers = data.data?.loc ?? []
  const topSpots = [...(data.data?.spots ?? [])].sort((a, b) => likesOf(b.id).length - likesOf(a.id).length)

  return (
    <div>
      {confirm.node}
      <PageHeader title="Kaart" subtitle="Waar is iedereen?" icon={<MapIcon className="text-ice-300" />} />
      <div className="relative isolate z-0 mb-3 overflow-hidden rounded-3xl ring-1 ring-white/10">
        <div ref={el} className="h-[55vh] w-full bg-navy-800" />
        <button onClick={locateMe} className="absolute left-3 top-3 z-[500] rounded-full bg-navy-900/90 p-2.5 shadow-lg" aria-label="Mijn locatie"><Navigation size={18} /></button>
        {addMode && <div className="absolute inset-x-3 top-3 z-[500] ml-12 rounded-2xl bg-orange-500 px-3 py-2 text-sm font-semibold shadow-lg">Tik op de kaart waar de plek is <button className="float-right" onClick={() => setAddMode(false)}><X size={16} /></button></div>}
        {spot && (
          <div className="absolute inset-x-3 bottom-3 z-[500] rounded-2xl bg-navy-900/95 p-3 shadow-xl">
            <div className="flex items-start gap-2">
              <span className="text-2xl">{kindEmoji(spot.kind)}</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{spot.name}</p>
                {spot.note && <p className="text-sm text-white/70">{spot.note}</p>}
                <p className="text-xs text-white/40">door {byId.get(spot.added_by)?.name}</p>
              </div>
              <button onClick={() => toggleLike(spot.id)} className={`btn btn-sm ${likesOf(spot.id).some((l) => l.participant_id === meId) ? 'bg-orange-500' : 'bg-white/10'}`}><Heart size={14} /> {likesOf(spot.id).length}</button>
              {(spot.added_by === meId || me?.is_admin) && <button onClick={() => removeSpot(spot)} className="rounded-lg bg-white/10 p-2 text-red-300" aria-label="Verwijderen"><Trash2 size={14} /></button>}
            </div>
          </div>
        )}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2">
        {sharing !== null || mineShared ? (
          <button className="btn bg-green-600" onClick={stopShare}><Navigation size={16} /> Stop delen</button>
        ) : (
          <button className="btn-primary" onClick={() => setShareOpen(true)}><Navigation size={16} /> Deel locatie</button>
        )}
        <button className="btn-ghost" onClick={() => { setAddMode(true); setSelected(null) }}><MapPin size={16} /> Plek toevoegen</button>
      </div>

      {sharers.length > 0 && (
        <div className="card mb-4 divide-y divide-white/5">
          {sharers.map((l) => (
            <button key={l.participant_id} className="flex w-full items-center gap-3 px-4 py-2.5 text-left" onClick={() => map.current?.setView([l.lat, l.lng], 15)}>
              <Avatar p={byId.get(l.participant_id)} size={30} />
              <span className="flex-1 text-sm font-semibold">{byId.get(l.participant_id)?.name}</span>
              <span className="text-xs text-white/50">{timeAgo(l.updated_at)}</span>
            </button>
          ))}
        </div>
      )}
      {sharers.length === 0 && <p className="mb-4 px-1 text-sm text-white/50">Niemand deelt nu zijn locatie. Delen is vrijwillig, tijdelijk en alleen zichtbaar voor de groep ({participants.filter((p) => p.active).length} personen).</p>}

      {topSpots.length > 0 && (
        <>
          <h2 className="mb-2 px-1 text-sm font-bold uppercase tracking-wider text-ice-200">Favoriete plekken</h2>
          <div className="card divide-y divide-white/5">
            {topSpots.map((s) => (
              <button key={s.id} className="flex w-full items-center gap-3 px-4 py-2.5 text-left" onClick={() => { setSelected(s.id); map.current?.setView([s.lat, s.lng], 15); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
                <span className="text-xl">{kindEmoji(s.kind)}</span>
                <span className="flex-1 text-sm"><b>{s.name}</b>{s.note && <span className="text-white/50"> · {s.note}</span>}</span>
                <span className="text-xs text-orange-400">❤ {likesOf(s.id).length}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <p className="mt-3 px-1 text-xs text-white/40">Je locatie wordt alleen bijgewerkt zolang de app openstaat en stopt automatisch na de gekozen tijd.</p>

      {shareOpen && (
        <Modal open onClose={() => setShareOpen(false)} title="Locatie delen">
          <p className="mb-3 text-sm text-white/70">Hoe lang wil je je locatie met de groep delen?</p>
          <div className="grid grid-cols-3 gap-2">
            {[30, 60, 180].map((m) => <button key={m} className="btn-primary" onClick={() => startShare(m)}>{m >= 60 ? `${m / 60} uur` : `${m} min`}</button>)}
          </div>
        </Modal>
      )}
      {newAt && <SpotForm at={newAt} onClose={() => setNewAt(null)} onSaved={data.reload} />}
      {!data.data && <Spinner />}
    </div>
  )
}

function SpotForm({ at, onClose, onSaved }: { at: [number, number]; onClose: () => void; onSaved: () => void }) {
  const { meId } = useApp()
  const [kind, setKind] = useState<SpotKind>('hut')
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const r = await supabase.from('map_spots').insert({ kind, name: name.trim(), note: note.trim() || null, lat: at[0], lng: at[1], added_by: meId })
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Plek toegevoegd 📍')
    onSaved()
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="Plek toevoegen">
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-5 gap-1.5">
          {SPOT_KINDS.map((k) => (
            <button type="button" key={k.kind} onClick={() => setKind(k.kind)} className={`flex flex-col items-center rounded-2xl py-2 text-[10px] ${kind === k.kind ? 'bg-orange-500' : 'bg-white/5'}`}><span className="text-2xl">{k.emoji}</span>{k.label.split(' ')[0]}</button>
          ))}
        </div>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Naam, bv. Schneekarhütte" required minLength={2} maxLength={80} />
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tip (optioneel), bv. beste Kaiserschmarrn" maxLength={300} />
        <button className="btn-primary w-full">Toevoegen</button>
      </form>
    </Modal>
  )
}
