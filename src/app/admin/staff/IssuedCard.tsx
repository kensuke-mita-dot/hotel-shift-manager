'use client'

import { Copy, X } from 'lucide-react'
import { toast } from 'sonner'

// ─── 発行したログイン情報（この画面でしか表示しない）────────────
export function IssuedCard({
  issued, onClose,
}: {
  issued: { name: string; loginId: string; pin: string; isReset: boolean }
  onClose: () => void
}) {
  const text = `${issued.name}さん\nシフト管理のログイン情報です。\nURL：${typeof window !== 'undefined' ? window.location.origin : ''}\nログインID：${issued.loginId}\n${issued.isReset ? '新しい' : '初期'}PIN：${issued.pin}\n最初のログインでPINを自分の番号に変更してください。`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('コピーしました')
    } catch {
      toast.error('コピーできませんでした。手で控えてください')
    }
  }

  return (
    <div className="bg-white border-2 border-gray-900 rounded-xl p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-gray-900">
            {issued.name} さんの{issued.isReset ? 'PINを再発行しました' : 'ログイン情報を発行しました'}
          </p>
          <p className="text-xs text-gray-500 mt-0.5">PINはこの画面を閉じると二度と表示されません。本人に渡すまで控えておいてください。</p>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-700" title="閉じる"><X className="w-4 h-4" /></button>
      </div>
      <div className="flex gap-8 mt-4">
        <div>
          <p className="text-xs text-gray-500">ログインID</p>
          <p className="text-2xl font-mono font-semibold tracking-wider text-gray-900">{issued.loginId}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">{issued.isReset ? '新しいPIN' : '初期PIN'}</p>
          <p className="text-2xl font-mono font-semibold tracking-[0.3em] text-gray-900">{issued.pin}</p>
        </div>
      </div>
      <button onClick={copy}
        className="mt-4 inline-flex items-center gap-2 px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-700 hover:bg-gray-50">
        <Copy className="w-4 h-4" />LINEなどに貼れる文面をコピー
      </button>
    </div>
  )
}
