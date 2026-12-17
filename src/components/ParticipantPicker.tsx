import { Check } from 'lucide-react'
import type { Participant } from '../lib/types'
import { Avatar } from './ui'

/** Raster met deelnemers om er één (of meerdere) te kiezen. */
export function ParticipantPicker({
  participants,
  selected,
  onToggle,
  exclude = [],
  multi = false,
}: {
  participants: Participant[]
  selected: string[]
  onToggle: (id: string) => void
  exclude?: string[]
  multi?: boolean
}) {
  const list = participants.filter((p) => p.active && !exclude.includes(p.id))
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {list.map((p) => {
        const on = selected.includes(p.id)
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onToggle(p.id)}
            className={`relative flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 transition active:scale-95 ${on ? 'border-orange-500 bg-orange-500/20' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}
          >
            <Avatar p={p} size={46} ring={on ? 'ice' : undefined} />
            <span className="w-full truncate text-center text-xs font-semibold">{p.name}</span>
            {on && (
              <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-orange-500">
                <Check size={13} strokeWidth={3} />
              </span>
            )}
            {multi && !on && <span className="absolute right-1.5 top-1.5 h-5 w-5 rounded-full border border-white/30" />}
          </button>
        )
      })}
    </div>
  )
}
