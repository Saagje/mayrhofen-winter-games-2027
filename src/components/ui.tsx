import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { X, ArrowUp, ArrowDown, ChevronLeft } from 'lucide-react'
import { avatarUrl } from '../lib/supabase'
import type { Participant } from '../lib/types'

export function Avatar({ p, size = 40, ring }: { p?: Participant | null; size?: number; ring?: 'gold' | 'silver' | 'bronze' | 'ice' }) {
  const url = avatarUrl(p?.avatar_path)
  const ringCls = ring ? { gold: 'ring-gold', silver: 'ring-silver', bronze: 'ring-bronze', ice: 'ring-ice-400' }[ring] : 'ring-white/20'
  const initials = (p?.name ?? '?').split(/\s+/).map((s) => s[0]).join('').slice(0, 2).toUpperCase()
  const hue = ((p?.slot ?? 1) * 47) % 360
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full ring-2 ${ringCls} grid place-items-center font-bold text-white`}
      style={{ width: size, height: size, fontSize: size * 0.38, background: url ? undefined : `linear-gradient(135deg, hsl(${hue} 70% 45%), hsl(${(hue + 40) % 360} 70% 30%))` }}
    >
      {url ? <img src={url} alt={p?.name} className="h-full w-full object-cover" loading="lazy" /> : initials}
    </div>
  )
}

const ROOT_PAGES = ['/', '/klassement', '/stemmen', '/fotos', '/meer']

/** Terugknop voor subpagina's (in de geïnstalleerde app is er geen browserknop). */
export function BackButton() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  if (ROOT_PAGES.includes(pathname)) return null
  const canGoBack = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0
  return (
    <button onClick={() => (canGoBack ? navigate(-1) : navigate('/meer'))} className="-ml-1 mb-1 flex items-center gap-0.5 rounded-full py-1 pr-2 text-sm font-semibold text-ice-300 active:opacity-60" aria-label="Terug">
      <ChevronLeft size={20} /> Terug
    </button>
  )
}

export function PageHeader({ title, subtitle, icon, right }: { title: string; subtitle?: string; icon?: ReactNode; right?: ReactNode }) {
  return (
    <header className="safe-top mb-4 flex items-end justify-between gap-3">
      <div>
        <BackButton />
        {subtitle && <p className="text-xs font-semibold uppercase tracking-[.2em] text-ice-300">{subtitle}</p>}
        <h1 className="h-display flex items-center gap-2 text-3xl">
          {icon}
          {title}
        </h1>
      </div>
      {right}
    </header>
  )
}

export function Section({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mb-5 ${className}`}>
      {(title || action) && (
        <div className="mb-2 flex items-center justify-between px-1">
          {title && <h2 className="text-sm font-bold uppercase tracking-wider text-ice-200">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function Tabs<T extends string>({ value, onChange, options, className = '' }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div className={`no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${value === o.value ? 'bg-ice-200 text-navy-900 shadow' : 'bg-white/10 text-white/80 hover:bg-white/15'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[2000] flex items-end justify-center bg-navy-950/80 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        className={`animate-fade safe-bottom max-h-[calc(100dvh-env(safe-area-inset-top)-2.5rem)] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-navy-800 px-5 pb-5 shadow-2xl sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 -mx-5 mb-3 flex items-center justify-between gap-3 bg-navy-800/95 px-5 pb-3 pt-5 backdrop-blur">
          <h3 className="h-display text-xl">{title}</h3>
          <button onClick={onClose} className="shrink-0 rounded-full bg-white/15 p-2.5 active:scale-90" aria-label="Sluiten">
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Empty({ icon, text, children }: { icon?: ReactNode; text: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-8 text-center text-white/70">
      <div className="text-4xl">{icon ?? '❄️'}</div>
      <p>{text}</p>
      {children}
    </div>
  )
}

export function Spinner({ label = 'Laden…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-ice-200">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-ice-300 border-t-transparent" />
      {label}
    </div>
  )
}

export function ErrorBox({ error }: { error?: string | null }) {
  if (!error) return null
  return <div className="mb-3 rounded-2xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-sm text-red-100">{error}</div>
}

export function RankChange({ change }: { change: number | null }) {
  if (change === null || change === 0) return <span className="w-8 text-center text-xs text-white/30">–</span>
  return change > 0 ? (
    <span className="flex w-8 items-center justify-center text-xs font-bold text-emerald-400"><ArrowUp size={12} />{change}</span>
  ) : (
    <span className="flex w-8 items-center justify-center text-xs font-bold text-red-400"><ArrowDown size={12} />{-change}</span>
  )
}

export const medalFor = (rank: number) => (rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null)
export const ringFor = (rank: number) => (rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : undefined) as 'gold' | 'silver' | 'bronze' | undefined

// ---------- Toasts ----------
type Toast = { id: number; text: string; kind: 'ok' | 'err' }
let push: ((t: Toast) => void) | null = null
let seq = 0
export function toast(text: string, kind: 'ok' | 'err' = 'ok') {
  push?.({ id: ++seq, text, kind })
}
export function Toaster() {
  const [items, setItems] = useState<Toast[]>([])
  useEffect(() => {
    push = (t) => {
      setItems((x) => [...x, t])
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), 3500)
    }
    return () => {
      push = null
    }
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[3000] flex flex-col items-center gap-2 px-4 safe-top">
      {items.map((t) => (
        <div key={t.id} className={`animate-fade pointer-events-auto max-w-md rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl ${t.kind === 'ok' ? 'bg-ice-100 text-navy-900' : 'bg-red-500 text-white'}`}>
          {t.text}
        </div>
      ))}
    </div>
  )
}

/** Bevestigingsvraag zonder browser-popup. */
export function useConfirm() {
  const [state, setState] = useState<{ text: string; resolve: (v: boolean) => void } | null>(null)
  const ask = (text: string) => new Promise<boolean>((resolve) => setState({ text, resolve }))
  const close = (v: boolean) => {
    state?.resolve(v)
    setState(null)
  }
  const node = (
    <Modal open={!!state} onClose={() => close(false)} title="Weet je het zeker?">
      <p className="mb-5 text-white/80">{state?.text}</p>
      <div className="flex gap-3">
        <button className="btn-ghost flex-1" onClick={() => close(false)}>Annuleren</button>
        <button className="btn-primary flex-1" onClick={() => close(true)}>Ja, doorgaan</button>
      </div>
    </Modal>
  )
  return { ask, node }
}
