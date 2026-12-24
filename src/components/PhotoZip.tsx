import { useState } from 'react'
import { zipSync } from 'fflate'
import { Download } from 'lucide-react'
import { supabase, q, errMsg } from '../lib/supabase'
import { signedUrls } from '../lib/signedUrls'
import { useApp } from '../lib/app'
import { toast } from './ui'

type Row = { id: string; path: string; day: string; album: string | null; participant_id: string; created_at: string }
const safe = (s: string) => s.normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')

/** Alle foto's in één zip, per dag een map. Werkt het best op een laptop. */
export function PhotoZip() {
  const { byId } = useApp()
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null)

  async function run() {
    try {
      const rows = (await q(supabase.from('photos').select('id,path,day,album,participant_id,created_at').order('created_at'))) as Row[]
      if (!rows.length) return toast("Er zijn nog geen foto's", 'err')
      setProg({ done: 0, total: rows.length })
      const files: Record<string, Uint8Array> = {}
      for (let i = 0; i < rows.length; i += 20) {
        const batch = rows.slice(i, i + 20)
        const urls = await signedUrls(batch.map((r) => r.path))
        await Promise.all(batch.map(async (r, j) => {
          const url = urls[r.path]
          if (!url) return
          const buf = new Uint8Array(await (await fetch(url)).arrayBuffer())
          const folder = r.album === 'heenweg' ? '0-heenweg' : r.day
          const who = safe(byId.get(r.participant_id)?.name ?? 'onbekend')
          files[`winter-games-2027/${folder}/${r.created_at.slice(11, 16).replace(':', '')}-${who}-${String(i + j + 1).padStart(4, '0')}.jpg`] = buf
        }))
        setProg({ done: Math.min(i + 20, rows.length), total: rows.length })
      }
      const zip = zipSync(files, { level: 0 })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }))
      a.download = 'winter-games-2027-fotos.zip'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
      toast(`${Object.keys(files).length} foto's gedownload 📦`)
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setProg(null)
    }
  }

  return (
    <div>
      <button className="btn-ghost w-full" onClick={run} disabled={!!prog}>
        <Download size={18} /> {prog ? `Foto's ophalen… ${prog.done}/${prog.total}` : "Alle foto's downloaden (zip)"}
      </button>
      <p className="mt-1 text-xs text-white/40">Per dag een map, plus de heenweg. Doe dit het liefst op een laptop met wifi: het telt mee voor het maandelijkse dataverkeer.</p>
    </div>
  )
}
