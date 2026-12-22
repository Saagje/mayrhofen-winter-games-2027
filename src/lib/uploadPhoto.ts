import { supabase } from './supabase'
import { compressPhoto } from './images'

/** Verkleint en uploadt een foto naar het album; geeft het id van de nieuwe foto terug. */
export async function uploadPhoto(file: File, meId: string, day: string, caption?: string | null, album?: string | null): Promise<string> {
  const c = await compressPhoto(file)
  const id = crypto.randomUUID()
  const path = `${meId}/${id}.jpg`
  const thumb = `${meId}/${id}_t.jpg`
  const s = supabase.storage.from('photos')
  const up1 = await s.upload(path, c.full, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (up1.error) throw up1.error
  const up2 = await s.upload(thumb, c.thumb, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (up2.error) throw up2.error
  const ins = await supabase.from('photos').insert({ id, participant_id: meId, path, thumb_path: thumb, width: c.width, height: c.height, day, caption: caption || null, ...(album ? { album } : {}) })
  if (ins.error) throw ins.error
  return id
}
