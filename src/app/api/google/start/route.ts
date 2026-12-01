// GET /api/google/start
// 「Googleカレンダーに全日程を反映」ボタン。Googleの許可画面へ移動する（管理者だけ）。
import { randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import { getMyProfile } from '@/lib/session'
import { authUrl, googleConfigured } from '@/lib/google-calendar'
import { requestOrigin } from '@/lib/request-origin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const origin = requestOrigin(req)
  const back = (q: string) => NextResponse.redirect(`${origin}/account/calendar?${q}`)
  const me = await getMyProfile()
  if (!me) return NextResponse.redirect(`${origin}/login`)
  if (me.role !== 'admin' || !me.is_active) return back('gerror=' + encodeURIComponent('管理者のみ使えます'))
  if (!googleConfigured()) return back('gerror=' + encodeURIComponent('Google連携の設定がまだです'))

  // 戻ってきたときに本人の操作か確かめるための値（10分だけ有効）
  const state = randomBytes(16).toString('hex')
  const res = NextResponse.redirect(authUrl(origin, state))
  res.cookies.set('g_oauth_state', state, { httpOnly: true, secure: origin.startsWith('https'), sameSite: 'lax', path: '/api/google', maxAge: 600 })
  return res
}
