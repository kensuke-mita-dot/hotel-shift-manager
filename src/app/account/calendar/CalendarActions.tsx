'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { issueCalendarToken, revokeCalendarToken } from '@/app/actions/calendar'

export function CalendarActions({ hasUrl }: { hasUrl: boolean }) {
  const [pending, start] = useTransition()
  const issue = () => {
    if (hasUrl && !confirm('URLを作り直すと、今のURLで登録したカレンダーは更新されなくなります。よろしいですか？')) return
    start(async () => {
      const r = await issueCalendarToken()
      if (r.error) toast.error(r.error)
      else toast.success(hasUrl ? 'URLを作り直しました' : 'URLを発行しました')
    })
  }
  const revoke = () => {
    if (!confirm('URLを止めると、登録したカレンダーは更新されなくなります。よろしいですか？')) return
    start(async () => {
      const r = await revokeCalendarToken()
      if (r.error) toast.error(r.error)
      else toast.success('URLを止めました')
    })
  }
  return (
    <div className="flex items-center gap-2">
      <button onClick={issue} disabled={pending}
        className="h-10 px-4 rounded-btn bg-hs-blue text-white text-sm font-medium disabled:opacity-50 inline-flex items-center gap-2">
        {pending && <Loader2 className="w-4 h-4 animate-spin" />}
        {hasUrl ? 'URLを作り直す' : 'URLを発行する'}
      </button>
      {hasUrl && (
        <button onClick={revoke} disabled={pending}
          className="h-10 px-4 rounded-btn border border-hs-border bg-white text-sm text-hs-text-sub disabled:opacity-50">
          止める
        </button>
      )}
    </div>
  )
}
