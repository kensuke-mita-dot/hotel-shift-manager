'use server'

import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase-admin'
import { requireAdmin } from '@/lib/auth-guard'

/** カレンダー購読URL用のトークンを発行（再発行すると古いURLは使えなくなる） */
export async function issueCalendarToken(): Promise<{ error?: string }> {
  const guard = await requireAdmin()
  if ('error' in guard) return { error: guard.error }
  const token = randomBytes(24).toString('base64url')  // 32文字
  const { error } = await createAdminClient().from('profiles').update({ calendar_token: token }).eq('id', guard.userId)
  if (error) {
    const hint = /calendar_token/.test(error.message) ? '（Supabase に 013 の SQL が未適用の可能性があります）' : ''
    return { error: error.message + hint }
  }
  revalidatePath('/account/calendar')
  return {}
}

/** 購読URLを止める */
export async function revokeCalendarToken(): Promise<{ error?: string }> {
  const guard = await requireAdmin()
  if ('error' in guard) return { error: guard.error }
  const { error } = await createAdminClient().from('profiles').update({ calendar_token: null }).eq('id', guard.userId)
  if (error) return { error: error.message }
  revalidatePath('/account/calendar')
  return {}
}
