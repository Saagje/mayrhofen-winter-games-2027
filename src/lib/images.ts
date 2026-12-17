import imageCompression from 'browser-image-compression'

export type Compressed = { full: File; thumb: File; width: number; height: number }

async function dims(file: Blob): Promise<{ width: number; height: number }> {
  const bmp = await createImageBitmap(file)
  const r = { width: bmp.width, height: bmp.height }
  bmp.close()
  return r
}

/** Verkleint een foto (max 1600px, ±400 kB) en maakt een miniatuur (480px). */
export async function compressPhoto(file: File): Promise<Compressed> {
  const full = await imageCompression(file, { maxWidthOrHeight: 1600, maxSizeMB: 0.45, initialQuality: 0.82, fileType: 'image/jpeg', useWebWorker: false })
  const thumb = await imageCompression(full, { maxWidthOrHeight: 480, maxSizeMB: 0.06, initialQuality: 0.75, fileType: 'image/jpeg', useWebWorker: false })
  const d = await dims(full)
  return { full, thumb, ...d }
}

export async function compressAvatar(file: File): Promise<File> {
  return imageCompression(file, { maxWidthOrHeight: 400, maxSizeMB: 0.08, initialQuality: 0.8, fileType: 'image/jpeg', useWebWorker: false })
}
