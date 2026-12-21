// Pushserver: ontvangt een melding van de database (via pg_net) en verstuurt
// die als Web Push naar alle meegestuurde abonnementen.
import * as webpush from 'web-push'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const secret = process.env.PUSH_SECRET
  if (!secret || req.headers['x-push-secret'] !== secret) return res.status(401).json({ error: 'unauthorized' })

  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:noreply@example.com', process.env.VITE_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY)

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}
  const { title = 'Winter Games', body: text = '', url = '/', subscriptions = [] } = body
  const payload = JSON.stringify({ title, body: text, url })
  const gone = []
  let sent = 0
  await Promise.all(
    subscriptions.map(async (s) => {
      try {
        await webpush.sendNotification(s, payload, { TTL: 60 * 60 * 6, urgency: 'high' })
        sent++
      } catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) gone.push(s.endpoint)
      }
    }),
  )

  if (gone.length && process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY) {
    await fetch(`${process.env.VITE_SUPABASE_URL}/rest/v1/rpc/push_remove_endpoints`, {
      method: 'POST',
      headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${process.env.VITE_SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_secret: secret, p_endpoints: gone }),
    }).catch(() => {})
  }
  res.status(200).json({ sent, removed: gone.length })
}
