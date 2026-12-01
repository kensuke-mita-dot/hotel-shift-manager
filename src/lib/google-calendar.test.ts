import { describe, it, expect } from 'vitest'
import { googleEventId } from './google-calendar'

describe('Googleカレンダーの予定ID', () => {
  it('UUIDから決まり、使える文字（a〜v・数字）だけ', () => {
    const id = googleEventId('9F1C2B3A-4D5E-6F70-8192-A3B4C5D6E7F8')
    expect(id).toBe('hs9f1c2b3a4d5e6f708192a3b4c5d6e7f8')
    expect(/^[a-v0-9]{5,1024}$/.test(id)).toBe(true)
    expect(googleEventId('9f1c2b3a-4d5e-6f70-8192-a3b4c5d6e7f8')).toBe(id)
  })
})

import { vi, afterEach } from 'vitest'
import { syncToGoogle } from './google-calendar'

describe('Googleカレンダーへの反映', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('ある予定は更新、ない予定は作成、なくなったシフトの予定は削除', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      const method = init.method ?? 'GET'
      calls.push(`${method} ${url.replace(/\?.*/, '')}`)
      if (method === 'PUT' && url.endsWith('/hsaaaa1111')) return new Response('{}', { status: 200 })
      if (method === 'PUT') return new Response('{}', { status: 404 })
      if (method === 'POST') return new Response('{}', { status: 200 })
      if (method === 'GET') return new Response(JSON.stringify({ items: [{ id: 'hsaaaa1111' }, { id: 'hsold9999' }] }), { status: 200 })
      if (method === 'DELETE') return new Response(null, { status: 204 })
      return new Response('{}', { status: 500 })
    }))
    const r = await syncToGoogle('tok', [
      { uid: 'aaaa1111@dot-hotel-shift', date: '2026-12-02', allDay: true, summary: 'MAHB 朝 8-17' },
      { uid: 'bbbb2222@dot-hotel-shift', date: '2026-12-03', allDay: true, summary: '休み' },
    ], '2026-12-01', '2027-06-01')
    expect(r).toEqual({ upserted: 2, removed: 1, failed: 0 })
    expect(calls.some(c => c.startsWith('POST'))).toBe(true)
    expect(calls).toContain('DELETE https://www.googleapis.com/calendar/v3/calendars/primary/events/hsold9999')
    expect(calls.some(c => c.includes('hsaaaa1111') && c.startsWith('DELETE'))).toBe(false)
  })
})
