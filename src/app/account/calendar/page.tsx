import Link from 'next/link'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getMyProfile } from '@/lib/session'
import { createAdminClient } from '@/lib/supabase-admin'
import { CopyButton } from '@/components/admin/CopyButton'
import { CalendarActions } from './CalendarActions'

export default async function CalendarPage() {
  const profile = await getMyProfile()
  if (!profile) redirect('/login')
  if (profile.role !== 'admin') redirect('/staff/schedule')

  // トークンは本人の画面でだけ表示（service role で本人の行だけ読む）
  const { data } = await createAdminClient().from('profiles').select('calendar_token').eq('id', profile.id).maybeSingle()
  const token = (data as { calendar_token?: string | null } | null)?.calendar_token ?? null
  const h = headers()
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'dot-hotel-shift.vercel.app'
  const proto = h.get('x-forwarded-proto') ?? 'https'
  const url = token ? `${proto}://${host}/api/calendar/${token}.ics` : null

  return (
    <div className="p-4">
      <div className="max-w-xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-hs-text">Googleカレンダー連携</h1>
          <p className="text-sm text-hs-text-sub mt-1">
            自分が入っている<b>公開済みのシフト</b>を、Googleカレンダーに「MAHB 朝勤 8:00-17:00」のように日本時間で表示します。
          </p>
        </div>

        <div className="bg-white rounded-card border border-hs-border p-5 space-y-4">
          {url ? (
            <div>
              <p className="text-xs text-hs-text-sub mb-1">あなた専用の購読URL</p>
              <div className="flex items-center gap-2">
                <input readOnly value={url} aria-label="購読URL"
                  className="flex-1 min-w-0 h-10 px-3 rounded-btn border border-hs-input-border bg-hs-gray-lighter text-sm font-mono" />
                <CopyButton text={url} label="URLをコピー">コピー</CopyButton>
              </div>
              <p className="text-xs text-hs-danger mt-1.5">このURLを知っている人は誰でもあなたのシフトを見られます。他の人に共有しないでください。</p>
            </div>
          ) : (
            <p className="text-sm text-hs-text-sub">まだURLを発行していません。</p>
          )}
          <CalendarActions hasUrl={!!url} />
        </div>

        <div className="bg-white rounded-card border border-hs-border p-5">
          <h2 className="text-sm font-semibold text-hs-text mb-2">Googleカレンダーへの登録（パソコンで）</h2>
          <ol className="list-decimal pl-5 space-y-1.5 text-sm text-hs-text">
            <li>上の「コピー」でURLをコピー</li>
            <li>パソコンで Googleカレンダー を開き、左の「他のカレンダー」の「＋」→「URLで追加」</li>
            <li>URLを貼り付けて「カレンダーを追加」</li>
          </ol>
          <ul className="mt-3 space-y-1 text-xs text-hs-text-sub list-disc pl-5">
            <li>スマホのGoogleカレンダーアプリからは追加できません。パソコンで一度追加すると、スマホにも出ます。</li>
            <li>Google側の取り込みは数時間〜1日おきです。公開してすぐには反映されません。</li>
            <li>出るのは公開済みの勤務だけです（休み・有給は出ません）。月間で入れたメモは予定の説明欄に入ります。</li>
          </ul>
        </div>

        <p className="text-center text-sm">
          <Link href="/admin/daily" className="text-hs-text-sub underline">管理画面に戻る</Link>
        </p>
      </div>
    </div>
  )
}
