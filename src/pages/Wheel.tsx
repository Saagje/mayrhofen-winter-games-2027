import { useRef, useState } from 'react'
import confetti from 'canvas-confetti'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { WheelItem, WheelSpin } from '../lib/types'
import { Avatar, Empty, PageHeader, Spinner, toast } from '../components/ui'
import { timeAgo } from '../lib/time'

const COLORS = ['#ff7a1a', '#3aa8dd', '#f6c544', '#163061', '#e9620a', '#6cc2ea', '#d58a4b', '#21437f']

export default function Wheel() {
  const { meId, participants, byId } = useApp()
  const [target, setTarget] = useState(meId ?? '')
  const [rot, setRot] = useState(0)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ text: string; target: string } | null>(null)
  const rotRef = useRef(0)
  const data = useLive(['wheel_items', 'wheel_spins'], async () => {
    const [items, spins] = await Promise.all([q(supabase.from('wheel_items').select('*').eq('active', true).order('created_at').order('id')), q(supabase.from('wheel_spins').select('*').order('created_at', { ascending: false }).limit(30))])
    return { items: items as WheelItem[], spins: spins as WheelSpin[] }
  })
  if (!data.data) return <Spinner />
  const items = data.data.items
  const n = Math.max(items.length, 1)
  const a = 360 / n

  async function spin() {
    if (busy) return
    setBusy(true)
    setResult(null)
    try {
      const r = await rpc<{ item_id: string; text: string }>('spin_wheel', { p_target: target || meId })
      const i = Math.max(0, items.findIndex((x) => x.id === r.item_id))
      const base = Math.ceil(rotRef.current / 360) * 360 + 360 * 5
      const next = base - (i * a + a / 2) + (Math.random() - 0.5) * a * 0.6
      rotRef.current = next
      setRot(next)
      window.setTimeout(() => {
        setResult({ text: r.text, target: target || meId || '' })
        confetti({ particleCount: 90, spread: 70, origin: { y: 0.45 } })
        setBusy(false)
        data.reload()
      }, 4200)
    } catch (e) {
      toast(errMsg(e), 'err')
      setBusy(false)
    }
  }

  const R = 150
  const seg = (i: number) => {
    const s = ((i * a - 90) * Math.PI) / 180
    const e = (((i + 1) * a - 90) * Math.PI) / 180
    return `M ${R} ${R} L ${R + R * Math.cos(s)} ${R + R * Math.sin(s)} A ${R} ${R} 0 ${a > 180 ? 1 : 0} 1 ${R + R * Math.cos(e)} ${R + R * Math.sin(e)} Z`
  }

  return (
    <div>
      <PageHeader title="Challenge rad" subtitle="Draai en doe wat het rad zegt" icon={<span className="text-3xl">🎡</span>} />
      {items.length === 0 ? (
        <Empty icon="🎡" text="Het rad is nog leeg. De beheerder kan opdrachten toevoegen." />
      ) : (
        <>
          <label className="mb-3 block">
            <span className="label">Voor wie draai je?</span>
            <select className="input" value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy}>
              {participants.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.id === meId ? `${p.name} (ikzelf)` : p.name}</option>)}
            </select>
          </label>
          <div className="relative mx-auto mb-4 aspect-square w-full max-w-[320px]">
            <div className="absolute left-1/2 top-[-6px] z-10 -translate-x-1/2 text-3xl drop-shadow-lg">🔻</div>
            <svg viewBox="0 0 300 300" className="h-full w-full drop-shadow-2xl" style={{ transform: `rotate(${rot}deg)`, transition: busy ? 'transform 4s cubic-bezier(.17,.67,.21,1)' : 'none' }}>
              {items.map((it, i) => (
                <g key={it.id}>
                  <path d={seg(i)} fill={COLORS[i % COLORS.length]} stroke="#040b1c" strokeWidth={n > 36 ? 0.4 : 1.5} />
                  {n <= 36 && <text x={R} y={R} fill="#fff" fontSize="13" fontWeight="800" textAnchor="middle" transform={`rotate(${i * a + a / 2} ${R} ${R}) translate(0 ${-R * 0.78})`}>{i + 1}</text>}
                </g>
              ))}
              <circle cx={R} cy={R} r="26" fill="#08142e" stroke="#fff" strokeWidth="3" />
            </svg>
            <button onClick={spin} disabled={busy} className="absolute left-1/2 top-1/2 z-10 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-orange-500 text-sm font-black shadow-lg active:scale-95">{busy ? '…' : 'DRAAI'}</button>
          </div>
          {result && (
            <div className="animate-pop mb-4 rounded-3xl bg-gradient-to-br from-orange-500 to-gold p-5 text-center text-navy-900">
              <p className="text-sm font-semibold">{result.target === meId ? 'Jouw opdracht' : `Opdracht voor ${byId.get(result.target)?.name}`}</p>
              <p className="h-display mt-1 text-2xl leading-tight">{result.text}</p>
            </div>
          )}
          <details className="card mb-4 p-4 text-sm">
            <summary className="cursor-pointer font-semibold">Wat staat er op het rad? ({items.length})</summary>
            <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-white/70">{items.map((it) => <li key={it.id}>{it.text}</li>)}</ol>
          </details>
        </>
      )}
      {data.data.spins.length > 0 && (
        <>
          <h2 className="mb-2 px-1 text-sm font-bold uppercase tracking-wider text-ice-200">Laatste draaiers</h2>
          <div className="card divide-y divide-white/5">
            {data.data.spins.map((s) => (
              <div key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                <Avatar p={byId.get(s.target_id)} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{s.text}</p>
                  <p className="text-xs text-white/40">{byId.get(s.target_id)?.name}{s.spinner_id !== s.target_id && ` · gedraaid door ${byId.get(s.spinner_id)?.name}`} · {timeAgo(s.created_at)}</p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="mt-3 px-1 text-xs text-white/40">Het rad kiest eerlijk (op de server). Geen punten, wel eer. Max. 3 keer per minuut.</p>
    </div>
  )
}
