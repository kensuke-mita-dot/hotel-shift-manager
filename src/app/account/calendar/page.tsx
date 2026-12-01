import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarPlus, Download, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react'
import { getMyProfile } from '@/lib/session'
import { createAdminClient } from '@/lib/supabase-admin'
import { todayJST, addDays, weekday, WEEK_JA, cn } from '@/lib/utils'
import { isWorkKind, KIND_COLOR } from '@/lib/shift-kinds'
import { shiftEventTitle, googleCalendarAddUrl } from '@/lib/calendar-event'
import { googleConfigured } from '@/lib/google-calendar'
import type { FacilitySlot } from '@/types'

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: { synced?: string; removed?: string; failed?: string; gerror?: string }
}) {
  const profile = await getMyProfile()
  if (!profile) redirect('/login')
  if (profile.role !== 'admin') redirect('/staff/schedule')

  // 本人のシフトだけを service role で読む
  const db = createAdminClient()
  const today = todayJST()
  const until = addDays(today, 186)  // まとめてダウンロードと同じ範囲（約半年先まで）
  const [shRes, fRes, slRes, ntRes] = await Promise.all([
    db.from('published_shifts').select('id, facility_id, date, kind, start_time, end_time')
      .eq('staff_id', profile.id).gte('date', today).lte('date', until).order('date').order('start_time'),
    db.from('facilities').select('id, name'),
    db.from('facility_slots').select('*'),
    db.from('shift_notes').select('date, note').eq('staff_id', profile.id).gte('date', today).lte('date', until),
  ])

  const slots = (slRes.data ?? []) as FacilitySlot[]
  const facilityName = new Map((fRes.data ?? []).map(f => [f.id as string, f.name as string]))
  const noteBy = new Map((ntRes.error ? [] : ntRes.data ?? []).map(n => [n.date as string, n.note as string]))
  // 勤務・休み・有給をすべて出す
  const shifts = shRes.data ?? []

  return (
    <div className="p-4">
      <div className="max-w-xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-hs-text">Googleカレンダー連携</h1>
          <p className="text-sm text-hs-text-sub mt-1">
            自分が入っている<b>公開済みのシフト</b>を、Googleカレンダーの一番上（GMT+9 の欄）に
            「MAHB 夕 13-22」「休み」「有給」のような終日の予定として入れます。
          </p>
        </div>

        {/* 反映の結果 */}
        {searchParams.gerror ? (
          <div className="flex items-start gap-2 bg-hs-danger-bg border border-hs-danger-border rounded-btn px-3 py-2.5 text-sm text-hs-danger">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />{searchParams.gerror}
          </div>
        ) : searchParams.synced !== undefined && (
          <div className="flex items-start gap-2 bg-green-50 border border-green-200 rounded-btn px-3 py-2.5 text-sm text-green-800">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>
              Googleカレンダーに{searchParams.synced}件を反映しました
              {Number(searchParams.removed) > 0 && `（なくなったシフトの予定 ${searchParams.removed}件を削除）`}。
              {Number(searchParams.failed) > 0 && <b className="text-hs-danger"> {searchParams.failed}件は反映できませんでした。もう一度お試しください。</b>}
            </span>
          </div>
        )}

        {/* ボタン一発で反映（Google連携） */}
        <section className="bg-white rounded-card border border-hs-border p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-hs-text">ボタン一発で全日程を反映<span className="ml-2 text-[11px] font-normal text-hs-blue">おすすめ</span></h2>
            <p className="text-xs text-hs-text-sub mt-0.5">
              今日以降の公開済みシフト（{shifts.length}件。休み・有給を含む）を、自分のGoogleカレンダーに入れます。
              何度押しても重複しません。シフトを変えたあとに押すと、その日の予定も新しくなります。
            </p>
          </div>
          {googleConfigured() ? (
            <a href="/api/google/start"
              className="h-10 px-4 inline-flex items-center gap-2 rounded-btn text-sm font-medium bg-hs-blue text-white">
              <RefreshCw className="w-4 h-4" />Googleカレンダーに全日程を反映
            </a>
          ) : (
            <p className="text-xs text-hs-text-lighter">Google連携の設定がまだのため使えません（設定後に使えるようになります）。</p>
          )}
          <p className="text-xs text-hs-text-lighter">押すとGoogleの画面が開くので、会社のアカウントを選んで許可してください。反映されるのはメインのカレンダー（自分の名前のカレンダー）です。</p>
        </section>

        {/* まとめて追加（.ics をダウンロードして自分のカレンダーに取り込む） */}
        <section className="bg-white rounded-card border border-hs-border p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-hs-text">ファイルでまとめて追加する</h2>
            <p className="text-xs text-hs-text-sub mt-0.5">今日以降の公開済みシフト（{shifts.length}件。休み・有給を含む）を、自分のカレンダーに一度に入れます。</p>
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
            <p className="px-5 pb-5 text-sm text-hs-text-lighter">これから先の公開済みシフトはありません。</p>
          ) : (
            <ul className="divide-y divide-hs-border border-t border-hs-border">
              {shifts.map(s => {
                const wd = weekday(s.date)
                const title = shiftEventTitle(s, slots)
                const note = noteBy.get(s.date)
                const addUrl = googleCalendarAddUrl({
                  title,
                  date: s.date,
                  location: isWorkKind(s.kind) ? facilityName.get(s.facility_id) : undefined,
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

        <p className="text-center text-sm">
          <Link href="/admin/daily" className="text-hs-text-sub underline">管理画面に戻る</Link>
        </p>
      </div>
    </div>
  )
}
