import { describe, it, expect } from 'vitest'
import { shiftEventTitle, googleCalendarAddUrl } from './calendar-event'

const slots = [{ id: '1', facility_id: 'MAHB', key: 'morning', label: '朝', start_time: '08:00:00', end_time: '17:00:00', min_staff: 1, sort: 1 }]

describe('カレンダーの予定', () => {
  it('タイトルは「施設 勤務 時刻」', () => {
    expect(shiftEventTitle({ facility_id: 'MAHB', kind: 'morning', start_time: '08:00:00', end_time: '17:00:00' }, slots as never)).toBe('MAHB 朝勤 8:00-17:00')
    expect(shiftEventTitle({ facility_id: 'BHJ', kind: 'custom', start_time: '17:00:00', end_time: '22:00:00' }, [])).toBe('BHJ 浮き 17:00-22:00')
  })
  it('Googleカレンダーの追加URLは終日（翌日まで）', () => {
    const u = new URL(googleCalendarAddUrl({ title: 'MAHB 朝勤 8:00-17:00', date: '2026-12-31' }))
    expect(u.hostname).toBe('calendar.google.com')
    expect(u.searchParams.get('action')).toBe('TEMPLATE')
    expect(u.searchParams.get('dates')).toBe('20261231/20270101')
    expect(u.searchParams.get('text')).toBe('MAHB 朝勤 8:00-17:00')
  })
})
