// src/lib/google-calendar.ts
// Googleカレンダーへの一括反映（OAuth）。サーバー側だけで使う。
// ・トークンは保存しない（ボタンを押すたびにGoogleの許可画面を通り、その場で反映して捨てる）
// ・予定には決まったIDと目印（hotelshift=1）を付けるので、何度反映しても重複しない
// ・今は公開されていないシフトの予定（変更・削除された日）は、反映のときに消す
import type { CalendarEvent } from '@/lib/calendar-event'
import { nextDay } from '@/lib/calendar-event'

export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/calendar.events'
const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

export function googleConfigured(): boolean {
  return !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET
}

export function redirectUri(origin: string): string {
  return `${origin}/api/google/callback`
}

/** Googleの許可画面のURL */
export function authUrl(origin: string, state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: 'code',
    scope: GOOGLE_SCOPE,
    state,
    include_granted_scopes: 'true',
    prompt: 'select_account',
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${p.toString()}`
}

/** 認可コードをアクセストークンに交換 */
export async function exchangeCode(origin: string, code: string): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(origin),
      grant_type: 'authorization_code',
    }),
    cache: 'no-store',
  })
  const json = await res.json() as { access_token?: string; error_description?: string; error?: string; scope?: string }
  if (!res.ok || !json.access_token) throw new Error(json.error_description ?? json.error ?? 'Googleの認証に失敗しました')
  if (json.scope && !json.scope.split(' ').includes(GOOGLE_SCOPE)) throw new Error('カレンダーへの追加が許可されませんでした')
  return json.access_token
}

/**
 * Googleカレンダーの予定ID（英小文字 a〜v と数字、5文字以上）。
 * シフトのID（UUID）から決まるので、同じシフトは毎回同じ予定になる。
 */
export function googleEventId(shiftId: string): string {
  return 'hs' + shiftId.toLowerCase().replace(/[^0-9a-v]/g, '')
}

function eventBody(e: CalendarEvent, id: string) {
  return {
    id,
    summary: e.summary,
    location: e.location,
    description: e.description,
    start: { date: e.date },
    end: { date: nextDay(e.date) },
    transparency: 'transparent',       // 終日の予定で「予定あり」にしない
    status: 'confirmed',               // 一度消された予定も戻す
    extendedProperties: { private: { hotelshift: '1' } },
  }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/** 混み合い（短時間に作りすぎ）なら少し待ってやり直す */
function shouldRetry(status: number, text: string): boolean {
  if (status === 429 || status >= 500) return true
  return status === 403 && /rateLimitExceeded|userRateLimitExceeded|quotaExceeded|usageLimits/i.test(text)
}

async function call(token: string, method: string, url: string, body?: unknown): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    })
    if (res.ok || attempt >= 5) return res
    const text = await res.clone().text()
    if (!shouldRetry(res.status, text)) return res
    await sleep(Math.min(1000 * 2 ** attempt, 8000) + Math.random() * 500)
  }
}

/** 同時に n 件ずつ処理する */
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++])
  }))
}

/** 予定を反映（作成・更新）し、期間内で今はないシフトの予定を消す */
export async function syncToGoogle(token: string, events: CalendarEvent[], from: string, to: string):
  Promise<{ upserted: number; removed: number; failed: number; reason: string }> {
  const wanted = new Map(events.map(e => [googleEventId(e.uid.split('@')[0]), e]))
  let upserted = 0, removed = 0, failed = 0
  let reason = ''

  // Googleは同じ人の予定を短時間にたくさん作ると断るので、同時に少しずつ・断られたら待って再試行
  await pool(Array.from(wanted.entries()), 3, async ([id, e]) => {
    const body = eventBody(e, id)
    let res = await call(token, 'PUT', `${API}/${id}`, body)
    if (res.status === 404) res = await call(token, 'POST', API, body)
    if (res.ok) { upserted++; return }
    failed++
    const text = await res.text().catch(() => '')
    console.error('google calendar sync failed', res.status, text.slice(0, 300))
    if (!reason) reason = `${res.status} ${(text.match(/"message":\s*"([^"]+)"/)?.[1] ?? '').slice(0, 120)}`.trim()
  })

  // このツールが作った予定（目印つき）のうち、今はもうないシフトの分を消す
  const stale: string[] = []
  let pageToken: string | undefined
  do {
    const p = new URLSearchParams({
      privateExtendedProperty: 'hotelshift=1',
      timeMin: `${from}T00:00:00+09:00`,
      timeMax: `${nextDay(to)}T00:00:00+09:00`,
      maxResults: '2500',
      showDeleted: 'false',
    })
    if (pageToken) p.set('pageToken', pageToken)
    const res = await call(token, 'GET', `${API}?${p.toString()}`)
    if (!res.ok) break
    const json = await res.json() as { items?: { id: string }[]; nextPageToken?: string }
    for (const it of json.items ?? []) if (!wanted.has(it.id)) stale.push(it.id)
    pageToken = json.nextPageToken
  } while (pageToken)

  await pool(stale, 3, async id => {
    const res = await call(token, 'DELETE', `${API}/${id}`)
    if (res.ok || res.status === 410) removed++
  })

  return { upserted, removed, failed, reason }
}
