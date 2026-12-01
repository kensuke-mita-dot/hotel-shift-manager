// src/lib/calendar-event.ts
// シフトをカレンダーの予定にするときの共通処理。
// 予定は「終日」（Googleカレンダーの一番上、GMT+9 の欄）に「MAHB 夕 13-22」「休み」「有給」のように出す。
import type { FacilitySlot } from '@/types'

/** カレンダーに入れる予定（終日） */
export interface CalendarEvent {
  /** シフトごとに決まる識別子（例：<シフトID>@dot-hotel-shift） */
  uid: string
  date: string        // 'YYYY-MM-DD'
  summary: string
  location?: string
  description?: string
}

/** 勤務の短い呼び名（朝・夕・夜・朝夕・浮き・基本） */
export function shiftKindShort(kind: string, slots: FacilitySlot[], facilityId: string): string {
  if (kind === 'both') return '朝夕'
  if (kind === 'custom') return '浮き'
  if (kind === 'base') return '基本'
  const s = slots.find(x => x.facility_id === facilityId && x.key === kind)
  return s?.label ?? kind
}

/** 時刻を短く（「13:00」→「13」、「17:30」→「17:30」） */
const hm = (t: string) => {
  const h = String(Number(t.slice(0, 2)))
  const m = t.slice(3, 5)
  return m === '00' ? h : `${h}:${m}`
}

/**
 * 予定のタイトル。
 * 勤務は「MAHB 夕 13-22」、休みは「休み」、有給は「有給」（休み・有給は施設に関係ないので施設名なし）
 */
export function shiftEventTitle(s: { facility_id: string; kind: string; start_time: string; end_time: string }, slots: FacilitySlot[]): string {
  if (s.kind === 'off') return '休み'
  if (s.kind === 'paid_leave') return '有給'
  return `${s.facility_id} ${shiftKindShort(s.kind, slots, s.facility_id)} ${hm(s.start_time)}-${hm(s.end_time)}`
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
