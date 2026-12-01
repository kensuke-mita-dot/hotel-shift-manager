import Link from 'next/link'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { CalendarPlus, Download } from 'lucide-react'
import { getMyProfile } from '@/lib/session'
import { createAdminClient } from '@/lib/supabase-admin'
import { todayJST, addDays, weekday, WEEK_JA, cn } from '@/lib/utils'
import { isWorkKind, KIND_COLOR } from '@/lib/shift-kinds'
import { shiftEventTitle, googleCalendarAddUrl } from '@/lib/calendar-event'
import { CopyButton } from '@/components/admin/CopyButton'
import { CalendarActions } from './CalendarActions'
import type { FacilitySlot } from '@/types'

export default async function CalendarPage() {
  const profile = await getMyProfile()
  if (!profile) redirect('/login')
  if (profile.role !== 'admin') redirect('/staff/schedule')

  // 本人の行・本人のシフトだけを service role で読む
  const db = createAdminClient()
  const today = todayJST()
  const until = addDays(today, 62)
  const [pRes, shRes, fRes, slRes, ntRes] = await Promise.all([
    db.from('profiles').select('calendar_token').eq('id', profile.id).maybeSingle(),
    db.from('published_shifts').select('id, facility_id, date, kind, start_time, end_time')
      .eq('staff_id', profile.id).gte('date', today).lte('date', until).order('date').order('start_time'),
    db.from('facilities').select('id, name'),
    db.from('facility_slots').select('*'),
    db.from('shift_notes').select('date, note').eq('staff_id', profile.id).gte('date', today).lte('date', until),
  ])
  const token = (pRes.data as { calendar_token?: string | null } | null)?.calendar_token ?? null
  const h = headers()
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'dot-hotel-shift.vercel.app'
  const proto = h.get('x-forwarded-proto') ?? 'https'
  const url = token ? `${proto}://${host}/api/calendar/${token}.ics` : null

  const slots = (slRes.data ?? []) as FacilitySlot[]
  const facilityName = new Map((fRes.data ?? []).map(f => [f.id as string, f.name as string]))
  const noteBy = new Map((ntRes.error ? [] : ntRes.data ?? []).map(n => [n.date as string, n.note as string]))
  const shifts = (shRes.data ?? []).filter(s => isWorkKind(s.kind))

  return (
    <div className="p-4">
      <div className="max-w-xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-hs-text">Googleカレンダー連携</h1>
          <p className="text-sm text-hs-text-sub mt-1">
            自分が入っている<b>公開済みのシフト</b>を、Googleカレンダーの一番上（GMT+9 の欄）に
            「MAHB 朝勤 8:00-17:00」のような終日の予定として入れます。
          </p>
        </div>

        {/* まとめて追加（.ics をダウンロードして自分のカレンダーに取り込む） */}
        <section className="bg-white rounded-card border border-hs-border p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-hs-text">全日程をまとめて追加する<span className="ml-2 text-[11px] font-normal text-hs-blue">おすすめ</span></h2>
            <p className="text-xs text-hs-text-sub mt-0.5">今日以降の公開済みシフト（{shifts.length}件）を、自分のカレンダーに一度に入れます。</p>
          </div>
          <a href="/api/calendar/download"
            className={cn('h-10 px-4 inline-flex items-center gap-2 rounded-btn text-sm font-medium',
              shifts.length ? 'bg-hs-blue text-white' : 'bg-hs-gray-light text-hs-text-lighter pointer-events-none')}>
            <Download className="w-4 h-4" />全日程をダウンロード（.ics）
          </a>
          <ol className="list-decimal pl-5 space-y-1 text-xs text-hs-text-sub">
            <li>上のボタンでファイルをダウンロード</li>
            <li>パソコンでGoogleカレンダーを開き、右上の歯車 →「設定」→ 左の「インポート / エクスポート」</li>
            <li>「パソコンからファイルを選択」でダウンロードしたファイルを選び、「カレンダーに追加」で<b>自分のカレンダー</b>を選んで「インポート」</li>
          </ol>
          <p className="text-xs text-hs-text-lighter">公開後にシフトが変わった日は、カレンダー上で直すか、下の「1件ずつ追加」で入れ直してください。</p>
        </section>

        {/* 1件ずつ追加（自分のカレンダーに直接入る） */}
        <section className="bg-white rounded-card border border-hs-border">
          <div className="px-5 pt-4 pb-2">
            <h2 className="text-sm font-semibold text-hs-text">1件ずつ追加する</h2>
            <p className="text-xs text-hs-text-sub mt-0.5">「追加」を押すとGoogleカレンダーの登録画面が開きます。「保存」で自分のカレンダーに入ります。</p>
          </div>
          {shifts.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-hs-text-lighter">これから2か月の公開済みシフトはありません。</p>
          ) : (
            <ul className="divide-y divide-hs-border border-t border-hs-border">
              {shifts.map(s => {
                const wd = weekday(s.date)
                const title = shiftEventTitle(s, slots)
                const note = noteBy.get(s.date)
                const addUrl = googleCalendarAddUrl({
                  title,
                  date: s.date,
                  location: facilityName.get(s.facility_id),
                  details: [note ? `メモ：${note}` : '', 'HOTEL SHIFT の公開済みシフト'].filter(Boolean).join('\n'),
                })
                return (
                  <li key={s.id} className="flex items-center gap-3 px-5 py-2.5">
                    <div className="w-16 flex-shrink-0 text-sm tabular-nums whitespace-nowrap">
                      <span className="font-medium text-hs-text">{Number(s.date.slice(5, 7))}/{Number(s.date.slice(8))}</span>
                      <span className={cn('ml-0.5 text-xs', wd === 0 ? 'text-hs-danger' : wd === 6 ? 'text-hs-blue' : 'text-hs-text-lighter')}>{WEEK_JA[wd]}</span>
                    </div>
                    <div className="w-1 self-stretch rounded-full" style={{ background: KIND_COLOR[s.kind] ?? '#999' }} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-hs-text truncate">{title}</div>
                      {note && <div className="text-xs text-amber-800 truncate">メモ：{note}</div>}
                    </div>
                    <a href={addUrl} target="_blank" rel="noopener noreferrer"
                      className="flex-shrink-0 h-9 px-3 inline-flex items-center gap-1.5 rounded-btn border border-hs-border bg-white text-sm text-hs-text hover:border-hs-blue hover:text-hs-blue">
                      <CalendarPlus className="w-4 h-4" />追加
                    </a>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* まとめて自動で（購読） */}
        <section className="bg-white rounded-card border border-hs-border p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-hs-text">まとめて自動で入れる（購読URL）</h2>
            <p className="text-xs text-hs-text-sub mt-0.5">
              一度登録すると、公開したシフトが自動で入ります（同じく終日の予定）。自分のカレンダーとは別の「HOTEL SHIFT」というカレンダーとして表示されます。
            </p>
          </div>
          {url ? (
            <div>
              <div className="flex items-center gap-2">
                <input readOnly value={url} aria-label="購読URL"
                  className="flex-1 min-w-0 h-10 px-3 rounded-btn border border-hs-input-border bg-hs-gray-lighter text-sm font-mono" />
                <CopyButton text={url} label="URLをコピー">コピー</CopyButton>
              </div>
              <p className="text-xs text-hs-danger mt-1.5">このURLを知っている人は誰でもあなたのシフトを見られます。他の人に共有しないでください。</p>
            </div>
          ) : null}
          <CalendarActions hasUrl={!!url} />
          <details className="text-xs text-hs-text-sub">
            <summary className="cursor-pointer select-none">登録のしかた</summary>
            <ol className="list-decimal pl-5 mt-2 space-y-1">
              <li>URLを発行して「コピー」</li>
              <li>パソコンでGoogleカレンダーを開き、左の「他のカレンダー」の「＋」→「URLで追加」</li>
              <li>URLを貼り付けて「カレンダーを追加」</li>
            </ol>
            <p className="mt-2">スマホのアプリからは追加できません。Google側の取り込みは数時間〜1日おきです。</p>
          </details>
        </section>

        <p className="text-center text-sm">
          <Link href="/admin/daily" className="text-hs-text-sub underline">管理画面に戻る</Link>
        </p>
      </div>
    </div>
  )
}
