import { createClient } from '@supabase/supabase-js'

/**
 * service role（RLS を無視）のクライアント。requireAdmin() などで権限を確認した後でだけ使う。
 * Next.js は fetch の結果を自動で保存（キャッシュ）することがあるので、DBの読み書きは毎回取りに行く。
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
    }
  )
}
