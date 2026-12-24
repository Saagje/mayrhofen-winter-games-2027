import { useNow } from '../hooks/useLive'
import { viennaMidnight } from '../lib/time'

export function Countdown({ start, at, big = false }: { start?: string; at?: string; big?: boolean }) {
  const now = useNow(1000)
  const target = at ? new Date(at).getTime() : start ? viennaMidnight(start).getTime() : now
  const diff = Math.max(0, target - now)
  const d = Math.floor(diff / 86400000)
  const h = Math.floor((diff / 3600000) % 24)
  const m = Math.floor((diff / 60000) % 60)
  const s = Math.floor((diff / 1000) % 60)
  const cells = [
    [d, 'dagen'],
    [h, 'uur'],
    [m, 'min'],
    [s, 'sec'],
  ] as const
  return (
    <div className="grid grid-cols-4 gap-2">
      {cells.map(([v, l]) => (
        <div key={l} className="rounded-2xl bg-navy-900/60 py-3 text-center ring-1 ring-white/10">
          <div className={`h-display tabular-nums ${big ? 'text-6xl' : 'text-3xl'}`}>{String(v).padStart(2, '0')}</div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ice-300">{l}</div>
        </div>
      ))}
    </div>
  )
}
