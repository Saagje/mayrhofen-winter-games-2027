import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { MessageCircle } from 'lucide-react'
import { errMsg } from '../lib/supabase'
import { sendOrQueue } from '../lib/offline'
import { useApp } from '../lib/app'
import { Modal, toast } from './ui'

const KINDS = [
  { value: 'fout', label: '🐞 Iets werkt niet' },
  { value: 'idee', label: '💡 Idee' },
  { value: 'overig', label: '💬 Iets anders' },
] as const

export function FeedbackButton() {
  const { meId } = useApp()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<'fout' | 'idee' | 'overig'>('fout')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  if (!meId || pathname === '/beheer') return null

  async function send() {
    if (text.trim().length < 2) return
    setBusy(true)
    try {
      const res = await sendOrQueue({ type: 'insert', table: 'feedback', row: { id: crypto.randomUUID(), participant_id: meId, kind, page: pathname, message: text.trim() } })
      toast(res === 'queued' ? 'Bewaard, wordt verstuurd zodra je bereik hebt 📶' : 'Bedankt! Je bericht is verstuurd 🙌')
    } catch (e) {
      return toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
    setText('')
    setOpen(false)
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="fixed right-3 z-40 grid h-10 w-10 place-items-center rounded-full bg-navy-700/90 text-ice-200 shadow-lg ring-1 ring-white/15 backdrop-blur active:scale-90"
        style={{ bottom: 'calc(env(safe-area-inset-bottom) + 5.25rem)' }}
        aria-label="Feedback geven"
      >
        <MessageCircle size={18} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Iets kapot of een idee?">
        <p className="mb-3 text-sm text-white/60">We testen deze app tijdens de reis. Alles wat je meldt, helpt om hem beter te maken.</p>
        <div className="mb-3 flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button key={k.value} onClick={() => setKind(k.value)} className={`chip py-2 text-sm ${kind === k.value ? 'bg-orange-500 text-white' : 'bg-white/10'}`}>{k.label}</button>
          ))}
        </div>
        <textarea className="input min-h-28" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder={kind === 'fout' ? 'Wat ging er mis, en wat deed je net?' : 'Vertel!'} />
        <p className="mt-1 text-[11px] text-white/40">Pagina: {pathname}</p>
        <button className="btn-primary mt-3 w-full" disabled={busy || text.trim().length < 2} onClick={send}>Versturen</button>
      </Modal>
    </>
  )
}
