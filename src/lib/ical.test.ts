import { describe, it, expect } from 'vitest'
import { buildIcal, foldLine, icalEscape } from './ical'

describe('カレンダー（.ics）', () => {
  const ics = buildIcal('HOTEL SHIFT', [
    { uid: 'a@x', date: '2026-12-01', start: '08:00:00', end: '17:00:00', summary: 'MAHB 朝勤', location: 'MANGA ART HOTEL BAKUROCHO' },
    { uid: 'b@x', date: '2026-12-31', start: '22:00', end: '08:00', summary: 'BHJ 夜勤' },
  ], new Date('2026-12-01T00:00:00Z'))

  it('日本時間で開始・終了を書く', () => {
    expect(ics).toContain('DTSTART;TZID=Asia/Tokyo:20261201T080000')
    expect(ics).toContain('DTEND;TZID=Asia/Tokyo:20261201T170000')
    expect(ics).toContain('TZID:Asia/Tokyo')
  })
  it('夜勤は翌日に終わる（年またぎも）', () => {
    expect(ics).toContain('DTSTART;TZID=Asia/Tokyo:20261231T220000')
    expect(ics).toContain('DTEND;TZID=Asia/Tokyo:20270101T080000')
  })
  it('行は CRLF、75バイトで折り返す', () => {
    expect(ics.includes('\r\n')).toBe(true)
    const long = foldLine('DESCRIPTION:' + 'あ'.repeat(60))
    for (const l of long.split('\r\n')) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75)
  })
  it('終日の予定（Googleカレンダーの一番上の欄）', () => {
    const allDay = buildIcal('x', [{ uid: 'c@x', date: '2026-12-31', allDay: true, summary: 'MAHB 朝勤 8:00-17:00' }])
    expect(allDay).toContain('DTSTART;VALUE=DATE:20261231')
    expect(allDay).toContain('DTEND;VALUE=DATE:20270101')
  })
  it('特殊文字をエスケープ', () => {
    expect(icalEscape('a,b;c\nd')).toBe('a\\,b\;c\\nd')
  })
})
