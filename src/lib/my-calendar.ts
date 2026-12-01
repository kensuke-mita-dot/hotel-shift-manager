// src/lib/my-calendar.ts
// 本人の公開済みシフト（勤務・休み・有給）を、終日の予定（Googleカレンダーの一番上の欄）の一覧にする。
// Googleカレンダーへの反映（/api/google/callback）で使う。
import { createAdminClient } from '@/lib/supabase-admin'
import { shiftEventTitle } from '@/lib/calendar-event'
import type { CalendarEvent } from '@/lib/calendar-event'
import type { FacilitySlot } from '@/types'

export async function myShiftEvents(staffId: string, from: string, to: string): Promise<CalendarEvent[] | null> {
  const db = createAdminClient()
  const [shRes, fRes, slRes, ntRes] = await Promise.all([
    db.from('published_shifts').select('id, facility_id, date, kind, start_time, end_time')
      .eq('staff_id', staffId).gte('date', from).lte('date', to).order('date'),
    db.from('facilities').select('id, name'),
    db.from('facility_slots').select('*'),
    db.from('shift_notes').select('date, note').eq('staff_id', staffId).gte('date', from).lte('date', to),
  ])
  if (shRes.error) return null

  const facilityName = new Map((fRes.data ?? []).map(f => [f.id as string, f.name as string]))
  const slots = (slRes.data ?? []) as FacilitySlot[]
  const noteBy = new Map((ntRes.error ? [] : ntRes.data ?? []).map(n => [n.date as string, n.note as string]))

  return (shRes.data ?? [])
    .map(s => ({
      // 同じシフトは同じ UID（取り込み直しても同じ予定として扱われる）
      uid: `${s.id}@dot-hotel-shift`,
      date: s.date,
      summary: shiftEventTitle(s, slots),
      // 休み・有給は場所なし
      location: s.kind === 'off' || s.kind === 'paid_leave' ? undefined : facilityName.get(s.facility_id),
      description: [noteBy.get(s.date) ? `メモ：${noteBy.get(s.date)}` : '', 'HOTEL SHIFT の公開済みシフト'].filter(Boolean).join('\n'),
    }))
}
