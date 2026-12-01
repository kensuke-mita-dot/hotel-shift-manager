// Server Component — ヘッダー。未ログイン時は非表示
import Link from 'next/link'
import { createClient } from '@/lib/supabase-server'
import { getSessionUser, getMyProfile } from '@/lib/session'
import { logoutAction } from '@/app/actions/auth'

export async function Navbar() {
  const user = await getSessionUser()
  if (!user) return null

  // プロフィールと所属施設は同時に取る
  const [profile, { data: sf }] = await Promise.all([
    getMyProfile(),
    createClient().from('staff_facilities').select('facility_id').eq('staff_id', user.id),
  ])

  // スタッフは所属施設名を表示
  const facilityLabel = profile?.role === 'staff' && sf && sf.length > 0
    ? sf.map(r => r.facility_id).join('・')
    : '全施設'

  const userLabel = profile?.role === 'admin'
    ? `管理者 · ${facilityLabel}`
    : `${profile?.full_name ?? user.email ?? ''} · ${facilityLabel}`

  return (
    <header className="sticky top-0 z-30 h-14 bg-white border-b border-hs-border flex items-center justify-between px-4 flex-shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-bold text-hs-text tracking-wider whitespace-nowrap">HOTEL SHIFT</span>
        <span className="text-hs-border text-lg leading-none select-none">|</span>
        <span className="text-sm text-hs-text-sub truncate">{userLabel}</span>
      </div>

      <div className="flex items-center flex-shrink-0 ml-3">
      {profile?.role === 'admin' && (
        <Link href="/account/calendar"
          className="text-sm text-hs-text-light hover:text-hs-text px-2 py-1 rounded transition-colors min-h-tap inline-flex items-center">
          カレンダー連携
        </Link>
      )}
      {profile?.role === 'admin' && (
        <Link href="/account/password"
          className="text-sm text-hs-text-light hover:text-hs-text px-2 py-1 rounded transition-colors min-h-tap inline-flex items-center">
          パスワード変更
        </Link>
      )}
      <form action={logoutAction}>
        <button
          type="submit"
          className="text-sm text-hs-text-light hover:text-hs-text px-2 py-1 rounded transition-colors min-h-tap"
        >
          ログアウト
        </button>
      </form>
      </div>
    </header>
  )
}
