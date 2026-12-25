import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Camera, Heart, MessageCircle, Download, Trash2, Star, ImagePlus, Send } from 'lucide-react'
import { addDays, tripDays } from '../lib/time'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { useSignedUrls } from '../hooks/useSignedUrls'
import { supabase, q, errMsg } from '../lib/supabase'
import { queuePhoto } from '../lib/offline'
import type { Photo, PhotoComment, PhotoLike, PhotoOfDay } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, Tabs, toast, useConfirm } from '../components/ui'
import { formatDay, timeAgo } from '../lib/time'
import { signedUrls } from '../lib/signedUrls'

const shortDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }).replace('.', '')

export default function Photos() {
  const { meId, today, settings } = useApp()
  // Fototabs per datum: van de dag vóór de start (vertrek) t/m de laatste dag.
  const days = settings ? tripDays(addDays(settings.trip_start, -1), settings.trip_end) : []
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState<string>('alle')
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const data = useLive(['photos', 'photo_likes', 'photo_comments', 'photo_of_day'], async () => {
    const [photos, likes, comments, potd] = await Promise.all([
      q(supabase.from('photos').select('*').order('created_at', { ascending: false })),
      q(supabase.from('photo_likes').select('photo_id,participant_id')),
      q(supabase.from('photo_comments').select('*').order('created_at')),
      q(supabase.from('photo_of_day').select('*')),
    ])
    return { photos: photos as Photo[], likes: likes as PhotoLike[], comments: comments as PhotoComment[], potd: potd as PhotoOfDay[] }
  })

  const photos = data.data?.photos ?? []
  const isDay = filter !== 'alle' && filter !== 'overig' && filter !== 'heenweg'
  const shown = filter === 'alle' ? photos : filter === 'heenweg' ? photos.filter((p) => p.album === 'heenweg') : filter === 'overig' ? photos.filter((p) => !p.album && !days.includes(p.day)) : photos.filter((p) => !p.album && p.day === filter)
  const thumbs = useSignedUrls(shown.map((p) => p.thumb_path))
  const likeCount = useMemo(() => {
    const m = new Map<string, number>()
    data.data?.likes.forEach((l) => m.set(l.photo_id, (m.get(l.photo_id) ?? 0) + 1))
    return m
  }, [data.data?.likes])
  const potdIds = new Set(data.data?.potd.map((p) => p.photo_id))
  const openId = params.get('foto')
  const open = photos.find((p) => p.id === openId) ?? null
  const potdToday = isDay ? data.data?.potd.find((p) => p.day === filter) : undefined

  async function upload(files: FileList | null) {
    if (!files?.length || !meId) return
    const list = Array.from(files).slice(0, 20)
    const day = isDay ? filter : today
    setUploading({ done: 0, total: list.length })
    let ok = 0
    let queued = 0
    for (const file of list) {
      try {
        const res = await queuePhoto(file, meId, day, filter === 'heenweg' ? 'heenweg' : null)
        if (res === 'queued') queued++
        else ok++
      } catch (e) {
        toast(`Upload mislukt: ${errMsg(e)}`, 'err')
      }
      setUploading((u) => (u ? { ...u, done: u.done + 1 } : u))
    }
    setUploading(null)
    if (ok) toast(`${ok} foto${ok === 1 ? '' : "'s"} geplaatst 📸`)
    if (queued) toast(`${queued} foto${queued === 1 ? '' : "'s"} bewaard, ${queued === 1 ? 'wordt' : 'worden'} geplaatst zodra je bereik hebt 📶`)
    if (fileRef.current) fileRef.current.value = ''
  }

  const hasOther = photos.some((p) => !p.album && !days.includes(p.day))

  return (
    <div>
      <PageHeader
        title="Fotoalbum"
        subtitle={`${photos.length} foto's`}
        icon={<Camera className="text-ice-300" />}
        right={
          <button className="btn-primary btn-sm" onClick={() => fileRef.current?.click()} disabled={!!uploading}>
            <ImagePlus size={18} /> {uploading ? `${uploading.done}/${uploading.total}` : 'Uploaden'}
          </button>
        }
      />
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
      <Tabs
        value={filter}
        onChange={setFilter}
        options={[{ value: 'alle', label: 'Alle' }, { value: 'heenweg', label: '🚗 Heenweg' }, ...days.map((d) => ({ value: d, label: shortDate(d) })), ...(hasOther ? [{ value: 'overig', label: 'Overig' }] : [])]}
      />
      {isDay && <p className="-mt-2 mb-3 px-1 text-sm text-white/60">{formatDay(filter)}</p>}
      {filter === 'heenweg' && <p className="-mt-2 mb-3 px-1 text-sm text-white/60">Foto's van onderweg naar Mayrhofen. Wat je hier plaatst, komt in dit album.</p>}
      {potdToday && <PhotoOfDayBanner photo={photos.find((p) => p.id === potdToday.photo_id)} onOpen={(id) => setParams({ foto: id })} />}
      {!data.data ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <Empty icon="📸" text="Nog geen foto's hier. Upload de eerste!" />
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {shown.map((p) => (
            <button key={p.id} onClick={() => setParams({ foto: p.id })} className="relative aspect-square overflow-hidden rounded-xl bg-white/5">
              {thumbs[p.thumb_path] && <img src={thumbs[p.thumb_path]} alt="" loading="lazy" className="h-full w-full object-cover transition hover:scale-105" />}
              {potdIds.has(p.id) && <span className="absolute left-1 top-1 rounded-full bg-gold px-1.5 text-[10px] font-bold text-navy-900">★ Foto v/d dag</span>}
              {(likeCount.get(p.id) ?? 0) > 0 && (
                <span className="absolute bottom-1 right-1 flex items-center gap-0.5 rounded-full bg-navy-950/70 px-1.5 py-0.5 text-[10px] font-bold"><Heart size={10} className="fill-orange-500 text-orange-500" />{likeCount.get(p.id)}</span>
              )}
            </button>
          ))}
        </div>
      )}
      {open && data.data && (
        <PhotoModal photo={open} likes={data.data.likes} comments={data.data.comments} potd={data.data.potd} onClose={() => setParams({})} reload={data.reload} />
      )}
    </div>
  )
}

function PhotoOfDayBanner({ photo, onOpen }: { photo?: Photo; onOpen: (id: string) => void }) {
  const urls = useSignedUrls(photo ? [photo.thumb_path] : [])
  if (!photo) return null
  return (
    <button onClick={() => onOpen(photo.id)} className="mb-3 flex w-full items-center gap-3 rounded-2xl border border-gold/50 bg-gradient-to-r from-gold/25 to-transparent p-2 text-left">
      {urls[photo.thumb_path] && <img src={urls[photo.thumb_path]} className="h-14 w-14 rounded-xl object-cover" alt="" />}
      <div><p className="text-xs font-bold uppercase tracking-wider text-gold">★ Foto van de dag</p><p className="text-sm text-white/70">Tik om te bekijken</p></div>
    </button>
  )
}

function PhotoModal({ photo, likes, comments, potd, onClose, reload }: { photo: Photo; likes: PhotoLike[]; comments: PhotoComment[]; potd: PhotoOfDay[]; onClose: () => void; reload: () => void }) {
  const { meId, me, byId } = useApp()
  const urls = useSignedUrls([photo.path])
  const [text, setText] = useState('')
  const confirm = useConfirm()
  const myLike = likes.some((l) => l.photo_id === photo.id && l.participant_id === meId)
  const likers = likes.filter((l) => l.photo_id === photo.id)
  const thread = comments.filter((c) => c.photo_id === photo.id)
  const isPotd = potd.some((p) => p.photo_id === photo.id)
  const canDelete = photo.participant_id === meId || me?.is_admin

  async function toggleLike() {
    const r = myLike
      ? await supabase.from('photo_likes').delete().match({ photo_id: photo.id, participant_id: meId })
      : await supabase.from('photo_likes').insert({ photo_id: photo.id, participant_id: meId })
    if (r.error) toast(errMsg(r.error), 'err')
    reload()
  }
  async function comment(e: React.FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    const r = await supabase.from('photo_comments').insert({ photo_id: photo.id, participant_id: meId, body: text.trim().slice(0, 300) })
    if (r.error) toast(errMsg(r.error), 'err')
    else setText('')
    reload()
  }
  async function delComment(id: string) {
    if (!(await confirm.ask('Deze reactie verwijderen?'))) return
    const r = await supabase.from('photo_comments').delete().eq('id', id)
    if (r.error) toast(errMsg(r.error), 'err')
    reload()
  }
  async function download() {
    try {
      const url = (await signedUrls([photo.path]))[photo.path]
      const blob = await (await fetch(url)).blob()
      const file = new File([blob], `mayrhofen-2027-${photo.day}-${photo.id.slice(0, 6)}.jpg`, { type: 'image/jpeg' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Mayrhofen Winter Games 2027' })
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(file)
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('Opslaan mislukt', 'err')
    }
  }
  async function remove() {
    if (!(await confirm.ask('Deze foto definitief verwijderen?'))) return
    await supabase.storage.from('photos').remove([photo.path, photo.thumb_path])
    const r = await supabase.from('photos').delete().eq('id', photo.id)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Foto verwijderd')
    onClose()
  }
  async function togglePotd() {
    const r = isPotd
      ? await supabase.from('photo_of_day').delete().eq('day', photo.day)
      : await supabase.from('photo_of_day').upsert({ day: photo.day, photo_id: photo.id, chosen_at: new Date().toISOString() })
    if (r.error) toast(errMsg(r.error), 'err')
    else toast(isPotd ? 'Niet langer foto van de dag' : '★ Gekozen als foto van de dag')
    reload()
  }

  return (
    <Modal open onClose={onClose} title={formatDay(photo.day)} wide>
      {confirm.node}
      <div className="-mx-5 mb-3 bg-black">
        {urls[photo.path] ? <img src={urls[photo.path]} alt="" className="mx-auto max-h-[60vh] w-auto" /> : <div className="aspect-square" />}
      </div>
      <div className="mb-3 flex items-center gap-2">
        <Avatar p={byId.get(photo.participant_id)} size={32} />
        <div className="flex-1">
          <p className="text-sm font-semibold">{byId.get(photo.participant_id)?.name}</p>
          <p className="text-xs text-white/50">{timeAgo(photo.created_at)}</p>
        </div>
        {isPotd && <span className="chip bg-gold text-navy-900">★ Foto van de dag</span>}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button onClick={toggleLike} className={`btn-sm btn ${myLike ? 'bg-orange-500 text-white' : 'bg-white/10'}`}>
          <Heart size={16} className={myLike ? 'fill-white' : ''} /> {likers.length}
        </button>
        <span className="btn-sm btn bg-white/5"><MessageCircle size={16} /> {thread.length}</span>
        <button onClick={download} className="btn-sm btn-ghost"><Download size={16} /> Opslaan</button>
        {me?.is_admin && (
          <button onClick={togglePotd} className="btn-sm btn-ghost"><Star size={16} className={isPotd ? 'fill-gold text-gold' : ''} /> Foto v/d dag</button>
        )}
        {canDelete && <button onClick={remove} className="btn-sm btn-ghost text-red-300"><Trash2 size={16} /></button>}
      </div>
      {likers.length > 0 && <p className="mb-3 text-xs text-white/50">❤️ {likers.map((l) => byId.get(l.participant_id)?.name).join(', ')}</p>}
      <div className="mb-3 space-y-2">
        {thread.map((c) => (
          <div key={c.id} className="flex items-start gap-2">
            <Avatar p={byId.get(c.participant_id)} size={28} />
            <div className="flex-1 rounded-2xl bg-white/5 px-3 py-2">
              <p className="text-xs font-semibold text-ice-300">{byId.get(c.participant_id)?.name} <span className="font-normal text-white/40">· {timeAgo(c.created_at)}</span></p>
              <p className="text-sm">{c.body}</p>
            </div>
            {(c.participant_id === meId || me?.is_admin) && (
              <button onClick={() => delComment(c.id)} className="p-1 text-white/40" aria-label="Verwijderen"><Trash2 size={14} /></button>
            )}
          </div>
        ))}
      </div>
      <form onSubmit={comment} className="flex gap-2">
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Schrijf een reactie…" maxLength={300} />
        <button className="btn-primary px-4" aria-label="Plaatsen"><Send size={18} /></button>
      </form>
    </Modal>
  )
}
