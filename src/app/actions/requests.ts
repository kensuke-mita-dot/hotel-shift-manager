'use server'

import { createClient } from '@/lib/supabase-server'
import type { RequestType, ShiftRequest, FacilitySlot } from '@/types'
import { nextMonthJST, monthRange } from '@/lib/utils'
import { revalidatePath } from 'next/cache'
import { validateDayRequests, COMMENT_MAX } from '@/lib/requests'

export interface RequestsPageData {
  requests: ShiftRequest[]
  /** 日ごとのコメント（date → コメント） */
  comments: { date: string; comment: string }[]
  submittedAt: string | null
  extendedUntil: string | null
  primaryFacilitySlots: FacilitySlot[]
  availableSlotKeys: string[]
  deadlineDate: string
}

/** スタッフが希望を出せる月：来月から3か月分 */
export async function requestMonths(): Promise<string[]> {
  return requestMonthList()
}

function requestMonthList(): string[] {
  const [y, m] = nextMonthJST().split('-').map(Number)
  return [0, 1, 2].map(i => {
    const t = new Date(Date.UTC(y, m - 1 + i, 1))
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`
  })
}

/** 対象月の提出期限（前月15日） */
function deadlineFor(month: string): string {
  const [y, m] = month.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 2, 15))
  return t.toISOString().slice(0, 10)
}

export async function fetchRequestsData(userId: string, month: string): Promise<RequestsPageData> {
  const supabase = createClient()
  const { from, to } = monthRange(month)

  // 枠は件数が少ないので全施設分を同時に取り、所属施設で絞る
  const [requestsRes, submissionRes, facilitiesRes, slotsRes, commentsRes] = await Promise.all([
    supabase.from('shift_requests').select('*').eq('staff_id', userId).gte('date', from).lte('date', to),
    supabase.from('request_submissions').select('submitted_at, extended_until').eq('staff_id', userId).eq('month', `${month}-01`).maybeSingle(),
    supabase.from('staff_facilities').select('facility_id, is_primary').eq('staff_id', userId),
    supabase.from('facility_slots').select('*'),
    supabase.from('request_comments').select('date, comment').eq('staff_id', userId).gte('date', from).lte('date', to),
  ])

  const facilities = facilitiesRes.data ?? []
  const facilityIds = facilities.map((f: { facility_id: string }) => f.facility_id)
  const primaryFacilityId = facilities.find((f: { is_primary: boolean }) => f.is_primary)?.facility_id
    ?? facilityIds[0]
    ?? null

  let primaryFacilitySlots: FacilitySlot[] = []
  let availableSlotKeys: string[] = []

  if (facilityIds.length > 0) {
    const allSlots = ((slotsRes.data ?? []) as FacilitySlot[]).filter(s => facilityIds.includes(s.facility_id))
    primaryFacilitySlots = allSlots.filter(s => s.facility_id === primaryFacilityId)
    availableSlotKeys = Array.from(new Set(allSlots.map(s => s.key)))
  }

  return {
    requests: (requestsRes.data ?? []) as ShiftRequest[],
    // SQL 015 未適用でも画面が出るように、読めなければ空にする
    comments: commentsRes.error ? [] : (commentsRes.data ?? []) as { date: string; comment: string }[],
    submittedAt: submissionRes.data?.submitted_at ?? null,
    extendedUntil: submissionRes.data?.extended_until ?? null,
    primaryFacilitySlots,
    availableSlotKeys,
    deadlineDate: deadlineFor(month),
  }
}

export async function saveAndSubmitRequests(
  month: string,
  entries: { date: string; type: RequestType; start_time?: string | null; end_time?: string | null }[],
  comments: { date: string; comment: string }[] = [],
): Promise<{ error?: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: '認証エラー' }
  if (!requestMonthList().includes(month)) return { error: 'この月の希望は出せません' }
  const { from, to } = monthRange(month)
  if (entries.some(e => e.date < from || e.date > to)) return { error: '対象月以外の日付が含まれています' }
  const commentRows = comments
    .map(c => ({ date: c.date, comment: c.comment.trim() }))
    .filter(c => c.comment)
  if (commentRows.some(c => c.date < from || c.date > to)) return { error: '対象月以外の日付が含まれています' }
  if (commentRows.some(c => c.comment.length > COMMENT_MAX)) return { error: `コメントは${COMMENT_MAX}文字までです` }
  // 1日に複数の希望を入れられる（「休」は単独のみ）
  const byDate = new Map<string, typeof entries>()
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e])
  for (const [date, list] of Array.from(byDate)) {
    const msg = validateDayRequests(list)
    if (msg) return { error: `${Number(date.slice(5, 7))}/${Number(date.slice(8))}：${msg}` }
  }

  // 当月分を全削除してから挿入（空欄になった日の削除漏れを防ぐ）
  const { error: delError } = await supabase
    .from('shift_requests')
    .delete()
    .eq('staff_id', user.id)
    .gte('date', from)
    .lte('date', to)
  if (delError) return { error: delError.message }

  if (entries.length > 0) {
    const rows = entries.map(e => ({
      staff_id: user.id,
      date: e.date,
      type: e.type,
      start_time: e.start_time ?? null,
      end_time: e.end_time ?? null,
    }))
    const { error } = await supabase.from('shift_requests').insert(rows)
    if (error) {
      if (/duplicate|unique/i.test(error.message)) {
        return { error: '時間指定を2つ出す準備がまだできていません。管理者に連絡してください' }
      }
      return { error: error.message }
    }
  }

  // コメントも当月分を入れ替える
  const { error: cDelError } = await supabase
    .from('request_comments').delete().eq('staff_id', user.id).gte('date', from).lte('date', to)
  if (cDelError) {
    // SQL 015 未適用：コメントがなければ希望だけ提出できるようにする
    if (commentRows.length > 0) return { error: 'コメントを保存できませんでした。管理者に連絡してください（' + cDelError.message + '）' }
  } else if (commentRows.length > 0) {
    const { error } = await supabase.from('request_comments')
      .insert(commentRows.map(c => ({ staff_id: user.id, ...c })))
    if (error) return { error: error.message }
  }

  const { error: submitError } = await supabase.rpc('submit_requests', { p_month: `${month}-01` })
  if (submitError) return { error: submitError.message }

  revalidatePath('/staff/requests')
  return {}
}
