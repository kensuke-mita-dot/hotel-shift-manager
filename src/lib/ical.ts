// src/lib/ical.ts
// Googleカレンダーなどで購読できる iCalendar（.ics）を作る。
// 時刻はすべて日本時間（Asia/Tokyo）で書くので、カレンダー側の表示も日本時間で正しく出る。

export interface IcalEvent {
  uid: string
  date: string        // 'YYYY-MM-DD'
  /** 終日の予定にする（Googleカレンダーの一番上の欄に出る）。true なら start/end は使わない */
  allDay?: boolean
  start?: string      // 'HH:MM' or 'HH:MM:SS'
  end?: string        // 終了が開始以前なら翌日扱い（夜勤）
  summary: string
  location?: string
  description?: string
}

/** テキストのエスケープ（\ ; , 改行） */
export function icalEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** 1行75バイトを超えないように折り返す（続きの行は先頭に空白） */
export function foldLine(line: string): string {
  const out: string[] = []
  let cur = ''
  let bytes = 0
  for (const ch of Array.from(line)) {
    const b = Buffer.byteLength(ch)
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0 }
    cur += ch; bytes += b
  }
  out.push(cur)
  return out.join('\r\n ')
}

const ymd = (date: string) => date.replace(/-/g, '')
const hms = (t: string) => t.slice(0, 5).replace(':', '') + '00'

import { nextDay } from '@/lib/calendar-event'

export function buildIcal(calName: string, events: IcalEvent[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//dot Inc.//HOTEL SHIFT//JA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icalEscape(calName)}`,
    'X-WR-TIMEZONE:Asia/Tokyo',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Tokyo',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0900',
    'TZOFFSETTO:+0900',
    'TZNAME:JST',
    'END:STANDARD',
    'END:VTIMEZONE',
  ]
  for (const e of events) {
    let when: string[]
    if (e.allDay || !e.start || !e.end) {
      when = [`DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${ymd(nextDay(e.date))}`]
    } else {
      const overnight = e.end.slice(0, 5) <= e.start.slice(0, 5)
      when = [`DTSTART;TZID=Asia/Tokyo:${ymd(e.date)}T${hms(e.start)}`,
        `DTEND;TZID=Asia/Tokyo:${ymd(overnight ? nextDay(e.date) : e.date)}T${hms(e.end)}`]
    }
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      ...when,
      'TRANSP:TRANSPARENT',
      `SUMMARY:${icalEscape(e.summary)}`,
      ...(e.location ? [`LOCATION:${icalEscape(e.location)}`] : []),
      ...(e.description ? [`DESCRIPTION:${icalEscape(e.description)}`] : []),
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}
