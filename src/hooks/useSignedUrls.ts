import { useEffect, useState } from 'react'
import { signedUrls } from '../lib/signedUrls'

export function useSignedUrls(paths: string[]) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = paths.join('|')
  useEffect(() => {
    let alive = true
    if (paths.length) signedUrls(paths).then((u) => alive && setUrls(u))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return urls
}
