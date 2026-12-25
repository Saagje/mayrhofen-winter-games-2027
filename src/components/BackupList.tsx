import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

/** Overzicht van de nachtelijke back-ups (alleen beheer). */
export function BackupList() {
  const [files, setFiles] = useState<{ name: string; size: number }[] | null>(null)
  useEffect(() => {
    supabase.storage.from('backups').list('', { limit: 60, sortBy: { column: 'name', order: 'desc' } }).then(({ data }) =>
      setFiles((data ?? []).filter((f) => f.name.endsWith('.json.gz')).map((f) => ({ name: f.name, size: (f.metadata as { size?: number } | null)?.size ?? 0 }))),
    )
  }, [])
  async function download(name: string) {
    const { data } = await supabase.storage.from('backups').createSignedUrl(name, 60, { download: true })
    if (data?.signedUrl) location.href = data.signedUrl
  }
  if (!files) return null
  return (
    <div className="rounded-2xl bg-white/5 p-3 text-sm">
      <p className="mb-1 font-semibold">🛟 Automatische back-ups</p>
      <p className="mb-2 text-xs text-white/50">Elke nacht om 04:00 wordt alles opgeslagen (30 dagen bewaard).</p>
      {files.length === 0 ? <p className="text-xs text-white/40">De eerste back-up komt vannacht.</p> : (
        <div className="flex flex-wrap gap-1.5">
          {files.slice(0, 7).map((f) => (
            <button key={f.name} className="chip bg-white/10" onClick={() => download(f.name)}>{f.name.slice(0, 10)} · {Math.max(1, Math.round(f.size / 1024))} kB</button>
          ))}
        </div>
      )}
    </div>
  )
}
