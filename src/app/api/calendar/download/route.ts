// GET /api/calendar/download
// ログイン中の管理者の、今日以降の公開済みシフトをまとめた .ics ファイル。
// Googleカレンダーの「インポート」で自分のカレンダーを選んで取り込むと、全日程が終日の予定として一度に入る。
import { getMyProfile } from '@/lib/session'
import { buildIcal } from '@/lib/ical'
import { myShiftEvents } from '@/lib/my-calendar'
import { addDays, todayJST } from '@/lib/utils'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET() {
  const me = await getMyProfile()
  if (!me) return new Response('ログインが必要です', { status: 401 })
  if (me.role !== 'admin' || !me.is_active) return new Response('管理者のみ使えます', { status: 403 })

  const today = todayJST()
  const events = await myShiftEvents(me.id, today, addDays(today, 186))
  if (!events) return new Response('シフトを読み込めませんでした', { status: 500 })

  return new Response(buildIcal(`HOTEL SHIFT（${me.full_name}）`, events), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="hotel-shift-${today}.ics"`,
      'Cache-Control': 'no-store',
    },
  })
}
