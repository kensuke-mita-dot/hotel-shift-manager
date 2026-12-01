// GET /api/calendar/<token>.ics
// 管理者の「自分の公開済みシフト」を終日の予定としてカレンダー（iCalendar）で返す。Googleカレンダーの「URLで追加」用。
// ログインなしで読まれるので、推測できない長いトークンで本人を特定する（再発行すると古いURLは使えなくなる）。
import { createAdminClient } from '@/lib/supabase-admin'
import { buildIcal } from '@/lib/ical'
import { myShiftEvents } from '@/lib/my-calendar'
import { addDays, todayJST } from '@/lib/utils'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const token = params.token.replace(/\.ics$/, '')
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return new Response('Not found', { status: 404 })

  const { data: me } = await createAdminClient().from('profiles')
    .select('id, full_name, role, is_active').eq('calendar_token', token).maybeSingle()
  // 管理者だけ（停止中・スタッフは出さない）
  if (!me || me.role !== 'admin' || !me.is_active) return new Response('Not found', { status: 404 })

  // 2か月前〜4か月先の公開済みシフト
  const today = todayJST()
  const events = await myShiftEvents(me.id, addDays(today, -62), addDays(today, 124))
  if (!events) return new Response('Error', { status: 500 })

  return new Response(buildIcal(`HOTEL SHIFT（${me.full_name}）`, events), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="hotel-shift.ics"',
      'Cache-Control': 'no-store',
    },
  })
}
