// GET /api/calendar/<token>.ics
// 管理者の「自分の公開済みシフト」をカレンダー（iCalendar）で返す。Googleカレンダーの「URLで追加」用。
// ログインなしで読まれるので、推測できない長いトークンで本人を特定する（再発行すると古いURLは使えなくなる）。
import { createAdminClient } from '@/lib/supabase-admin'
import { buildIcal, type IcalEvent } from '@/lib/ical'
import { addDays, todayJST } from '@/lib/utils'
import { isWorkKind } from '@/lib/shift-kinds'
import type { FacilitySlot } from '@/types'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

function shiftName(kind: string, slots: FacilitySlot[], fid: string): string {
  if (kind === 'both') return '朝夕（通し）'
  if (kind === 'custom') return '浮き'
  if (kind === 'base') return '基本'
  const s = slots.find(x => x.facility_id === fid && x.key === kind)
  return s ? `${s.label}勤` : kind
}

export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const token = params.token.replace(/\.ics$/, '')
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return new Response('Not found', { status: 404 })

  const db = createAdminClient()
  const { data: me } = await db.from('profiles')
    .select('id, full_name, role, is_active').eq('calendar_token', token).maybeSingle()
  // 管理者だけ（停止中・スタッフは出さない）
  if (!me || me.role !== 'admin' || !me.is_active) return new Response('Not found', { status: 404 })

  // 2か月前〜4か月先の公開済みシフト
  const today = todayJST()
  const [shRes, fRes, slRes, ntRes] = await Promise.all([
    db.from('published_shifts').select('id, facility_id, date, kind, start_time, end_time')
      .eq('staff_id', me.id).gte('date', addDays(today, -62)).lte('date', addDays(today, 124)).order('date'),
    db.from('facilities').select('id, name'),
    db.from('facility_slots').select('*'),
    db.from('shift_notes').select('date, note').eq('staff_id', me.id).gte('date', addDays(today, -62)).lte('date', addDays(today, 124)),
  ])
  if (shRes.error) return new Response('Error', { status: 500 })

  const facilityName = new Map((fRes.data ?? []).map(f => [f.id as string, f.name as string]))
  const slots = (slRes.data ?? []) as FacilitySlot[]
  const noteBy = new Map((ntRes.error ? [] : ntRes.data ?? []).map(n => [n.date as string, n.note as string]))

  const events: IcalEvent[] = (shRes.data ?? [])
    .filter(s => isWorkKind(s.kind))
    .map(s => ({
      uid: `${s.id}@dot-hotel-shift`,
      date: s.date,
      start: s.start_time,
      end: s.end_time,
      summary: `${s.facility_id} ${shiftName(s.kind, slots, s.facility_id)}`,
      location: facilityName.get(s.facility_id),
      description: [
        `${s.start_time.slice(0, 5)}-${s.end_time.slice(0, 5)}`,
        noteBy.get(s.date) ? `メモ：${noteBy.get(s.date)}` : '',
        'HOTEL SHIFT の公開済みシフト',
      ].filter(Boolean).join('\n'),
    }))

  return new Response(buildIcal(`HOTEL SHIFT（${me.full_name}）`, events), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="hotel-shift.ics"',
      'Cache-Control': 'no-store',
    },
  })
}
