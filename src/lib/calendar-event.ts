// src/lib/calendar-event.ts
// シフトをカレンダーの予定にするときの共通処理。
// 予定は「終日」（Googleカレンダーの一番上、GMT+9 の欄）に「MAHB 朝勤 8:00-17:00」のように出す。
import type { FacilitySlot } from '@/types'

/** 勤務の呼び名（朝勤・夕勤・朝夕（通し）・浮き・基本…） */
export function shiftKindName(kind: string, slots: FacilitySlot[], facilityId: string): string {
  if (kind === 'both') return '朝夕（通し）'
  if (kind === 'custom') return '浮き'
  if (kind === 'base') return '基本'
  const s = slots.find(x => x.facility_id === facilityId && x.key === kind)
  return s ? `${s.label}勤` : kind
}

/** 時刻を「8:00」の形に */
const hm = (t: string) => `${Number(t.slice(0, 2))}:${t.slice(3, 5)}`

/** 予定のタイトル（例：「MAHB 朝勤 8:00-17:00」） */
export function shiftEventTitle(s: { facility_id: string; kind: string; start_time: string; end_time: string }, slots: FacilitySlot[]): string {
  return `${s.facility_id} ${shiftKindName(s.kind, slots, s.facility_id)} ${hm(s.start_time)}-${hm(s.end_time)}`
}

const ymd = (date: string) => date.replace(/-/g, '')
export function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Googleカレンダーの「予定を作成」画面を開くURL（終日の予定。押した人のカレンダーに保存される） */
export function googleCalendarAddUrl(e: { title: string; date: string; details?: string; location?: string }): string {
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${ymd(e.date)}/${ymd(nextDay(e.date))}`,
  })
  if (e.details) p.set('details', e.details)
  if (e.location) p.set('location', e.location)
  return `https://calendar.google.com/calendar/render?${p.toString()}`
}
