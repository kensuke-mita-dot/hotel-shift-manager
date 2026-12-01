// GET /api/google/callback
// Googleの許可画面から戻ってくる先。受け取ったトークンで、今日以降の公開済みシフトを
// 本人のGoogleカレンダー（メインのカレンダー）に終日の予定として反映する。トークンは保存しない。
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getMyProfile } from '@/lib/session'
import { myShiftEvents } from '@/lib/my-calendar'
import { exchangeCode, syncToGoogle, googleConfigured } from '@/lib/google-calendar'
import { requestOrigin } from '@/lib/request-origin'
import { addDays, todayJST } from '@/lib/utils'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 60

export async function GET(req: Request) {
  const origin = requestOrigin(req)
  const back = (q: string) => {
    const res = NextResponse.redirect(`${origin}/account/calendar?${q}`)
    res.cookies.delete({ name: 'g_oauth_state', path: '/api/google' })
    return res
  }
  const fail = (msg: string) => back('gerror=' + encodeURIComponent(msg))

  const url = new URL(req.url)
  if (url.searchParams.get('error')) return fail('Googleでの許可がキャンセルされました')
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  if (!code || !state || state !== cookies().get('g_oauth_state')?.value) return fail('もう一度ボタンから操作してください')

  const me = await getMyProfile()
  if (!me) return NextResponse.redirect(`${origin}/login`)
  if (me.role !== 'admin' || !me.is_active) return fail('管理者のみ使えます')
  if (!googleConfigured()) return fail('Google連携の設定がまだです')

  try {
    const token = await exchangeCode(origin, code)
    const from = todayJST()
    const to = addDays(from, 186)
    const events = await myShiftEvents(me.id, from, to)
    if (!events) return fail('シフトを読み込めませんでした')
    const r = await syncToGoogle(token, events, from, to)
    const why = r.failed > 0 && r.reason ? `&why=${encodeURIComponent(r.reason)}` : ''
    return back(`synced=${r.upserted}&removed=${r.removed}&failed=${r.failed}${why}`)
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Googleカレンダーへの反映に失敗しました')
  }
}
