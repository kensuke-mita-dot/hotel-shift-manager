'use client'

import { Fragment, useState, useTransition } from 'react'
import { ShieldCheck, User, KeyRound, Pencil, Copy, X, ChevronUp, ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import {
  createStaff,
  resetPin,
  updateStaffSettings,
  extendDeadline,
  extendDeadlineAll,
  setStaffActive,
  setIsStaff,
  updateRole,
  fetchStaffList,
  setStaffOrder,
  type StaffListItem,
  type StaffPayInfo,
} from '@/app/actions/staff'
import { REQUESTS_ENABLED } from '@/types'
import { yen, nextMonthJST, todayJST, addDays } from '@/lib/utils'
import { defaultWage } from '@/lib/pay'
import type { Facility, UserRole } from '@/types'

const AVATAR_COLORS = [
  '#9FE1CB', '#B5D4F4', '#F5C4B3', '#CECBF6',
  '#FAC775', '#F4C0D1', '#C0DD97', '#D3D1C7',
]
const avatarColor = (id: string) =>
  AVATAR_COLORS[parseInt(id.replace(/\D/g, '').slice(-4) || '0', 10) % AVATAR_COLORS.length]
const initials = (name: string) => {
  const p = name.trim().split(/\s+/)
  return p.length >= 2 ? p[0][0] + p[1][0] : name.slice(0, 2)
}

function fmtDatetime(iso: string) {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function fmtDateShort(dateStr: string) {
  const [, m, day] = dateStr.split('-').map(Number)
  return `${m}/${day}`
}

function defaultExtendDate() {
  return addDays(todayJST(), 7)
}

interface Props {
  initialStaff: StaffListItem[]
  currentUserId: string
  facilities: Facility[]
}

export function StaffClient({ initialStaff, currentUserId, facilities }: Props) {
  const [staff, setStaff] = useState(initialStaff)
  const [filterFacility, setFilterFacility] = useState<string>('all')
  const [showAdmins, setShowAdmins] = useState(false)
  const [showInvite, setShowInvite] = useState(false)
  const [isPending, startTransition] = useTransition()

  // 追加フォーム
  const [invName, setInvName] = useState('')
  const [invFacilities, setInvFacilities] = useState<string[]>([])
  const [invPrimary, setInvPrimary] = useState('')
  const [inviting, setInviting] = useState(false)

  // 発行直後のログイン情報（この画面を離れると二度と表示されない）
  const [issued, setIssued] = useState<{ name: string; loginId: string; pin: string; isReset: boolean } | null>(null)
  // 所属・時給の編集中の行
  const [editingId, setEditingId] = useState<string | null>(null)

  // 期限延長
  const [extendingId, setExtendingId] = useState<string | null>(null)
  const [extendDate, setExtendDate] = useState(defaultExtendDate())

  async function refresh() {
    const result = await fetchStaffList()
    if (result.staff) setStaff(result.staff)
  }

  const displayStaff = showAdmins
    ? staff
    : staff.filter(s => s.role === 'staff' || s.isStaff)

  const filtered = filterFacility === 'all'
    ? displayStaff
    : displayStaff.filter(s => s.facilities.some(f => f.facilityId === filterFacility))

  // ─── 施設の中での並び替え（施設を1つ選んでいるときだけ）─────────
  // 並び順は「主な所属」の施設ごと。月間・日次・希望の表もこの順になる
  const mainOf = (m: StaffListItem) => m.facilities.find(f => f.isPrimary)?.facilityId ?? m.facilities[0]?.facilityId ?? null
  const canReorder = filterFacility !== 'all'
  const visibleGroup = canReorder ? filtered.filter(m => mainOf(m) === filterFacility) : []
  const moveStaff = (member: StaffListItem, dir: -1 | 1) => {
    const i = visibleGroup.findIndex(m => m.id === member.id)
    const neighbor = visibleGroup[i + dir]
    if (i < 0 || !neighbor) return
    // 表示していない人（管理者など）も含めた全員の順番を保存する
    const ids = staff.filter(m => mainOf(m) === filterFacility).map(m => m.id)
    const a = ids.indexOf(member.id), b = ids.indexOf(neighbor.id)
    ;[ids[a], ids[b]] = [ids[b], ids[a]]
    // 先に画面の並びを入れ替える
    setStaff(prev => {
      const next = [...prev]
      const x = next.findIndex(m => m.id === member.id), y = next.findIndex(m => m.id === neighbor.id)
      ;[next[x], next[y]] = [next[y], next[x]]
      return next
    })
    startTransition(async () => {
      const r = await setStaffOrder(filterFacility, ids)
      if (r.error) toast.error(r.error)
      await refresh()
    })
  }

  // 未提出カウントは role=staff または is_staff=true の人だけ
  const unsubmittedCount = staff
    .filter(s => s.isActive && !s.submittedAt && (s.role === 'staff' || s.isStaff))
    .length

  // ─── スタッフ追加（ID＋PIN発行）───────────────────────────────
  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!invName.trim()) return
    if (invFacilities.length === 0) { toast.error('所属施設を選択してください'); return }
    if (!invPrimary) { toast.error('主な所属を選択してください'); return }
    setInviting(true)
    const result = await createStaff({ fullName: invName, facilityIds: invFacilities, primaryFacilityId: invPrimary })
    setInviting(false)
    if (result.error || !result.loginId || !result.pin) { toast.error(`追加に失敗: ${result.error ?? '不明なエラー'}`); return }
    setIssued({ name: invName.trim(), loginId: result.loginId, pin: result.pin, isReset: false })
    setInvName(''); setInvFacilities([]); setInvPrimary('')
    setShowInvite(false)
    refresh()
  }

  // ─── PIN再発行 ─────────────────────────────────────────────────
  const handleResetPin = (member: StaffListItem) => {
    if (!member.loginId) return
    if (!confirm(`${member.fullName} のPINを再発行しますか？今のPINは使えなくなります。`)) return
    startTransition(async () => {
      const result = await resetPin(member.id)
      if (result.error || !result.pin) { toast.error(`再発行に失敗: ${result.error ?? '不明なエラー'}`); return }
      setIssued({ name: member.fullName, loginId: member.loginId!, pin: result.pin, isReset: true })
      refresh()
    })
  }

  // ─── 所属・時給の保存 ─────────────────────────────────────────
  const handleSaveSettings = async (
    member: StaffListItem,
    settings: { fullName?: string; facilityIds: string[]; primaryFacilityId: string | null; pay: StaffPayInfo },
  ) => {
    const result = await updateStaffSettings(member.id, settings)
    if (result.error) { toast.error(`保存に失敗: ${result.error}`); return }
    toast.success(`${settings.fullName?.trim() || member.fullName} の設定を保存しました`)
    setEditingId(null)
    refresh()
  }

  // ─── 期限延長 ──────────────────────────────────────────────────
  const handleExtend = (staffId: string, name: string) => {
    startTransition(async () => {
      const result = await extendDeadline(staffId, extendDate)
      if (result.error) { toast.error(result.error); return }
      const [, m, day] = extendDate.split('-').map(Number)
      toast.success(`${name}さんの期限を ${m}/${day} まで延長しました`)
      setExtendingId(null)
      refresh()
    })
  }

  // ─── 全員まとめて延長 ───────────────────────────────────────
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkDate, setBulkDate] = useState(defaultExtendDate())
  const targetMonthLabel = `${Number(nextMonthJST().slice(5))}月`

  const handleExtendAll = () => {
    const [, m, day] = bulkDate.split('-').map(Number)
    if (!confirm(`シフトに入る全員の${targetMonthLabel}の希望の提出期限を ${m}/${day} まで延長しますか？`)) return
    startTransition(async () => {
      const result = await extendDeadlineAll(bulkDate)
      if (result.error) { toast.error(result.error); return }
      toast.success(`${result.count ?? 0}名の期限を ${m}/${day} まで延長しました`)
      setBulkOpen(false)
      refresh()
    })
  }

  const handleCancelExtendAll = () => {
    if (!confirm(`全員の${targetMonthLabel}の延長を取り消しますか？（通常の期限に戻ります）`)) return
    startTransition(async () => {
      const result = await extendDeadlineAll(null)
      if (result.error) { toast.error(result.error); return }
      toast.success('全員の延長を取り消しました')
      refresh()
    })
  }

  const handleCancelExtend = (staffId: string, name: string) => {
    startTransition(async () => {
      const result = await extendDeadline(staffId, null)
      if (result.error) { toast.error(result.error); return }
      toast.success(`${name}さんの延長を取り消しました`)
      refresh()
    })
  }

  // ─── is_staff トグル（管理者がシフトに入るか）─────────────────
  const handleToggleIsStaff = (member: StaffListItem) => {
    const next = !member.isStaff
    startTransition(async () => {
      const result = await setIsStaff(member.id, next)
      if (result.error) { toast.error(result.error); return }
      toast.success(next
        ? `${member.fullName} をシフト対象に設定しました`
        : `${member.fullName} をシフト対象から外しました`)
      refresh()
    })
  }

  // ─── 停止 / 復帰 ────────────────────────────────────────────────
  const handleToggleActive = (member: StaffListItem) => {
    const label = member.isActive ? '停止' : '復帰'
    if (!confirm(`${member.fullName} を${label}にしますか？`)) return
    startTransition(async () => {
      const result = await setStaffActive(member.id, !member.isActive)
      if (result.error) { toast.error(result.error); return }
      toast.success(`${member.fullName} を${label}しました`)
      refresh()
    })
  }

  // ─── ロール変更 ─────────────────────────────────────────────────
  const handleRoleToggle = (member: StaffListItem) => {
    const newRole: UserRole = member.role === 'staff' ? 'admin' : 'staff'
    const label = newRole === 'admin' ? '管理者' : 'スタッフ'
    if (!confirm(`${member.fullName} のロールを「${label}」に変更しますか？`)) return
    startTransition(async () => {
      const result = await updateRole(member.id, newRole)
      if (result.error) { toast.error(`ロール変更に失敗: ${result.error}`); return }
      toast.success(`${member.fullName} のロールを${label}に変更しました`)
      refresh()
    })
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-6">
      <div className="max-w-5xl mx-auto space-y-4">

        {/* ── ヘッダー ── */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-gray-900">スタッフ管理</h1>
            <div className="flex items-center gap-3 mt-1 text-sm">
              <span className="text-gray-500">{staff.length}名登録中</span>
              {REQUESTS_ENABLED && unsubmittedCount > 0 && (
                <span className="font-medium text-red-600">未提出 {unsubmittedCount}名</span>
              )}
            </div>
          </div>
          <button
            onClick={() => setShowInvite(v => !v)}
            className="shrink-0 px-3 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            + スタッフを追加
          </button>
        </div>

        {/* ── 提出期限の一括延長 ── */}
        {REQUESTS_ENABLED && (
          <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
            <span className="text-gray-700">{targetMonthLabel}の希望の提出期限</span>
            {bulkOpen ? (
              <>
                <input type="date" value={bulkDate} onChange={e => setBulkDate(e.target.value)}
                  className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm" />
                <span className="text-gray-500">まで</span>
                <button onClick={handleExtendAll} disabled={isPending || !bulkDate}
                  className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                  全員を延長
                </button>
                <button onClick={() => setBulkOpen(false)} className="text-gray-400 hover:text-gray-600 text-sm">やめる</button>
              </>
            ) : (
              <>
                <button onClick={() => { setBulkDate(defaultExtendDate()); setBulkOpen(true) }} disabled={isPending}
                  className="px-3 py-1.5 border border-blue-200 text-blue-700 rounded-lg text-sm hover:bg-blue-50 disabled:opacity-50">
                  全員まとめて延長
                </button>
                {staff.some(s => s.extendedUntil) && (
                  <button onClick={handleCancelExtendAll} disabled={isPending}
                    className="text-xs text-gray-400 underline hover:text-red-500 disabled:opacity-50">
                    全員の延長を取り消す
                  </button>
                )}
              </>
            )}
            <span className="text-xs text-gray-400 ml-auto">個別の延長は下の一覧から</span>
          </div>
        )}

        {/* ── 発行したログイン情報 ── */}
        {issued && <IssuedCard issued={issued} onClose={() => setIssued(null)} />}

        {/* ── 追加フォーム ── */}
        {showInvite && (
          <form
            onSubmit={handleInvite}
            className="bg-white border border-blue-200 rounded-xl p-5 space-y-4"
          >
            <div>
              <p className="text-sm font-medium text-gray-800">新しいスタッフを追加</p>
              <p className="text-xs text-gray-500 mt-0.5">
                メールアドレスは不要です。追加するとログインIDと初期PINが表示されるので、本人に渡してください。
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">氏名 *</label>
                <input
                  type="text"
                  value={invName}
                  onChange={e => setInvName(e.target.value)}
                  placeholder="田中 花子"
                  required
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-gray-500 mb-2 block">所属施設（複数選択可）*</label>
              <div className="flex flex-wrap gap-3">
                {facilities.map(f => (
                  <label key={f.id} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={invFacilities.includes(f.id)}
                      onChange={e => {
                        setInvFacilities(prev =>
                          e.target.checked ? [...prev, f.id] : prev.filter(id => id !== f.id)
                        )
                        if (!e.target.checked && invPrimary === f.id) setInvPrimary('')
                      }}
                      className="rounded border-gray-300"
                    />
                    <span className="text-sm text-gray-700">{f.id}</span>
                  </label>
                ))}
              </div>
            </div>

            {invFacilities.length > 0 && (
              <div>
                <label className="text-xs text-gray-500 mb-2 block">主な所属 *</label>
                <div className="flex flex-wrap gap-3">
                  {invFacilities.map(fid => (
                    <label key={fid} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="primary"
                        value={fid}
                        checked={invPrimary === fid}
                        onChange={() => setInvPrimary(fid)}
                        className="border-gray-300"
                      />
                      <span className="text-sm text-gray-700">{fid}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowInvite(false)}
                className="px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
              >
                キャンセル
              </button>
              <button
                type="submit"
                disabled={inviting}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {inviting ? '追加中...' : '追加してIDを発行'}
              </button>
            </div>
          </form>
        )}

        {/* ── 施設フィルター + 管理者トグル ── */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFilterFacility('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors
              ${filterFacility === 'all'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300'}`}
          >
            全施設
          </button>
          {facilities.map(f => (
            <button
              key={f.id}
              onClick={() => setFilterFacility(f.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors
                ${filterFacility === f.id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300'}`}
            >
              {f.id}
            </button>
          ))}
          <span className="text-xs text-gray-400">
            {canReorder ? `↑↓で${filterFacility}の中の並び順を変えられます（月間・日次・希望の表もこの順）` : '施設を選ぶと並び順を変えられます'}
          </span>
          <div className="ml-auto">
            <button
              onClick={() => setShowAdmins(v => !v)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors
                ${showAdmins
                  ? 'bg-gray-900 text-white border-gray-900'
                  : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400'}`}
            >
              管理者を表示
            </button>
          </div>
        </div>

        {/* ── スタッフ一覧 ── */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">名前</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">所属施設・時給</th>
                {REQUESTS_ENABLED && <>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">{Number(nextMonthJST().slice(5))}月の希望</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">期限延長</th>
                </>}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map(member => (
                <Fragment key={member.id}>
                <tr
                  className={`border-b border-gray-50 transition-colors
                    ${!member.isActive ? 'opacity-50 bg-gray-50' : 'hover:bg-gray-50'}`}
                >
                  {/* 名前 */}
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      {canReorder && (
                        mainOf(member) === filterFacility ? (
                          <div className="flex flex-col -my-1">
                            <button onClick={() => moveStaff(member, -1)} disabled={isPending || visibleGroup[0]?.id === member.id}
                              className="h-4 w-5 flex items-center justify-center text-gray-400 hover:text-blue-600 disabled:opacity-25" title="上へ" aria-label={`${member.fullName}を上へ`}>
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => moveStaff(member, 1)} disabled={isPending || visibleGroup[visibleGroup.length - 1]?.id === member.id}
                              className="h-4 w-5 flex items-center justify-center text-gray-400 hover:text-blue-600 disabled:opacity-25" title="下へ" aria-label={`${member.fullName}を下へ`}>
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : <div className="w-5" title="主な所属が別の施設の人は、その施設で並び替えます" />
                      )}
                      <div
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-medium flex-shrink-0"
                        style={{ background: avatarColor(member.id), color: '#444' }}
                      >
                        {initials(member.fullName)}
                      </div>
                      <div>
                        <div className="font-medium text-gray-800">{member.fullName}</div>
                        {member.loginId ? (
                          <div className="flex items-center gap-1.5 text-xs text-gray-500">
                            <span className="font-mono">{member.loginId}</span>
                            {member.mustChangePin && (
                              <span className="px-1 rounded bg-orange-100 text-orange-700 text-[10px] whitespace-nowrap" title="初期PIN・再発行PINのまま">PIN未変更</span>
                            )}
                            <button
                              onClick={() => handleResetPin(member)}
                              disabled={isPending}
                              className="text-gray-400 hover:text-gray-800"
                              title="PINを再発行"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="text-xs text-gray-400">{member.email}</div>
                        )}
                        {!member.isActive && (
                          <div className="text-xs text-red-400 mt-0.5">停止中</div>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* 所属施設 */}
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {member.facilities.map(f => (
                        <span
                          key={f.facilityId}
                          className={`px-1.5 py-0.5 rounded text-xs font-medium
                            ${f.isPrimary
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-gray-100 text-gray-600'}`}
                        >
                          {f.facilityId}{f.isPrimary ? '（主）' : ''}
                        </span>
                      ))}
                      {member.facilities.length === 0 && (
                        <span className="text-gray-400 text-xs">未設定</span>
                      )}
                    </div>
                    <button
                      onClick={() => setEditingId(id => id === member.id ? null : member.id)}
                      className="mt-1 inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-900"
                      title="氏名・所属施設・時給・交通費を編集"
                    >
                      <span>
                        {member.pay.hourlyWage === null
                          ? `初期値 ${yen(defaultWage(member.facilities.find(f => f.isPrimary)?.facilityId ?? member.facilities[0]?.facilityId))}/h`
                          : `${yen(member.pay.hourlyWage)}/h`}
                      </span>
                      <span className="text-gray-300">·</span>
                      <span>
                        {member.pay.transportAmount === 0
                          ? '交通費なし'
                          : `${member.pay.transportType === 'monthly' ? '月' : '1出勤'}${yen(member.pay.transportAmount)}`}
                      </span>
                      <Pencil className="w-3 h-3" />
                    </button>
                  </td>

                  {REQUESTS_ENABLED && <>
                  {/* 提出状況 */}
                  <td className="px-4 py-3 text-xs">
                    {member.submittedAt ? (
                      <span className="text-green-700 font-medium">
                        ✓ 提出済 {fmtDatetime(member.submittedAt)}
                      </span>
                    ) : member.extendedUntil ? (
                      <span className="text-orange-600">未提出（延長中）</span>
                    ) : (
                      <span className="text-red-600 font-medium">未提出</span>
                    )}
                  </td>

                  {/* 期限延長 */}
                  <td className="px-4 py-3">
                    {extendingId === member.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="date"
                          value={extendDate}
                          onChange={e => setExtendDate(e.target.value)}
                          className="border border-gray-200 rounded px-2 py-1 text-xs"
                        />
                        <button
                          onClick={() => handleExtend(member.id, member.fullName)}
                          disabled={isPending}
                          className="px-2 py-1 bg-blue-600 text-white rounded text-xs hover:bg-blue-700 disabled:opacity-50"
                        >
                          決定
                        </button>
                        <button
                          onClick={() => setExtendingId(null)}
                          className="text-gray-400 hover:text-gray-600 text-xs"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        {member.extendedUntil && (
                          <span className="text-orange-600 text-xs">
                            {fmtDateShort(member.extendedUntil)}まで
                          </span>
                        )}
                        {member.extendedUntil ? (
                          <button
                            onClick={() => handleCancelExtend(member.id, member.fullName)}
                            disabled={isPending}
                            className="text-xs text-gray-400 underline hover:text-red-500 disabled:opacity-50"
                          >
                            取り消す
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setExtendingId(member.id)
                              setExtendDate(defaultExtendDate())
                            }}
                            disabled={isPending || !member.isActive}
                            className="text-xs text-blue-600 underline hover:text-blue-800 disabled:opacity-30"
                          >
                            延長
                          </button>
                        )}
                      </div>
                    )}
                  </td>

                  </>}

                  {/* 操作 */}
                  <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {/* 管理者のみ：シフトに入るトグル（自分自身も可） */}
                        {member.role === 'admin' && (
                          <label className="flex items-center gap-1 cursor-pointer text-xs text-gray-500 hover:text-gray-700">
                            <input
                              type="checkbox"
                              checked={member.isStaff}
                              disabled={isPending}
                              onChange={() => handleToggleIsStaff(member)}
                              className="rounded border-gray-300 w-3.5 h-3.5"
                            />
                            <span>シフト入る</span>
                          </label>
                        )}
                        {member.id !== currentUserId && (<>
                        <button
                          onClick={() => handleRoleToggle(member)}
                          disabled={isPending}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium transition-colors
                            ${member.role === 'admin'
                              ? 'bg-gray-900 text-white hover:bg-gray-700'
                              : 'bg-blue-100 text-blue-700 hover:bg-blue-200'}`}
                        >
                          {member.role === 'admin'
                            ? <><ShieldCheck className="w-3 h-3" />管理者</>
                            : <><User className="w-3 h-3" />スタッフ</>}
                        </button>
                        <button
                          onClick={() => handleToggleActive(member)}
                          disabled={isPending}
                          className={`text-xs px-2 py-1 rounded border transition-colors disabled:opacity-50
                            ${member.isActive
                              ? 'border-red-200 text-red-500 hover:bg-red-50'
                              : 'border-green-200 text-green-600 hover:bg-green-50'}`}
                        >
                          {member.isActive ? '停止' : '復帰'}
                        </button>
                        </>)}
                      </div>
                  </td>
                </tr>
                {editingId === member.id && (
                  <tr className="border-b border-gray-100 bg-gray-50/70">
                    <td colSpan={REQUESTS_ENABLED ? 5 : 3} className="px-4 py-4">
                      <SettingsEditor
                        member={member}
                        facilities={facilities}
                        onCancel={() => setEditingId(null)}
                        onSave={settings => handleSaveSettings(member, settings)}
                      />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={REQUESTS_ENABLED ? 5 : 3} className="px-4 py-8 text-center text-gray-400 text-sm">
                    スタッフが見つかりません
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ─── 所属施設・時給・交通費の編集 ─────────────────────────────
function SettingsEditor({
  member, facilities, onCancel, onSave,
}: {
  member: StaffListItem
  facilities: Facility[]
  onCancel: () => void
  onSave: (s: { fullName?: string; facilityIds: string[]; primaryFacilityId: string | null; pay: StaffPayInfo }) => Promise<void>
}) {
  const [name, setName]       = useState(member.fullName)
  const [facIds, setFacIds]   = useState<string[]>(member.facilities.map(f => f.facilityId))
  const [primary, setPrimary] = useState<string>(member.facilities.find(f => f.isPrimary)?.facilityId ?? '')
  // 空欄＝未設定（施設の初期時給）、0＝0円
  const [wage, setWage]       = useState(member.pay.hourlyWage === null ? '' : String(member.pay.hourlyWage))
  const [tType, setTType]     = useState<StaffPayInfo['transportType']>(member.pay.transportType)
  const [tAmount, setTAmount] = useState(String(member.pay.transportAmount ?? 0))
  const [saving, setSaving]   = useState(false)

  const input = 'border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    await onSave({
      fullName: name,
      facilityIds: facIds,
      primaryFacilityId: facIds.length ? (primary || null) : null,
      pay: { hourlyWage: wage.trim() === '' ? null : Number(wage), transportType: tType, transportAmount: Number(tAmount || 0) },
    })
    setSaving(false)
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="text-xs text-gray-500 mb-1 block">氏名</label>
        <input type="text" value={name} onChange={e => setName(e.target.value)} required maxLength={50}
          className={`${input} w-56`} />
      </div>
      <div className="flex flex-wrap gap-6">
        <div>
          <p className="text-xs text-gray-500 mb-2">所属施設（兼任は複数選択）</p>
          <div className="flex flex-wrap gap-3">
            {facilities.map(f => (
              <label key={f.id} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={facIds.includes(f.id)}
                  onChange={e => {
                    setFacIds(prev => e.target.checked ? [...prev, f.id] : prev.filter(id => id !== f.id))
                    if (!e.target.checked && primary === f.id) setPrimary('')
                    if (e.target.checked && !primary) setPrimary(f.id)
                  }}
                  className="rounded border-gray-300"
                />
                <span className="text-sm text-gray-700">{f.id}</span>
              </label>
            ))}
          </div>
        </div>
        {facIds.length > 1 && (
          <div>
            <p className="text-xs text-gray-500 mb-2">主な所属</p>
            <div className="flex flex-wrap gap-3">
              {facIds.map(fid => (
                <label key={fid} className="flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" name={`primary-${member.id}`} checked={primary === fid} onChange={() => setPrimary(fid)} />
                  <span className="text-sm text-gray-700">{fid}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="text-xs text-gray-500 mb-1 block">時給（円）</label>
          <input type="number" min={0} step={1} inputMode="numeric" value={wage}
            onChange={e => setWage(e.target.value)} placeholder={String(defaultWage(primary || facIds[0]) || 1200)} className={`${input} w-28`} />
          <p className="text-[11px] text-gray-400 mt-1 max-w-[220px]">空欄なら、勤務した施設の地域の初期時給（東京1,280円・京都1,180円・名古屋1,195円）で計算。時給が発生しない人は 0 を入力</p>
        </div>
        <div>
          <label className="text-xs text-gray-500 mb-1 block">交通費</label>
          <div className="flex gap-2">
            <select value={tType} onChange={e => setTType(e.target.value as StaffPayInfo['transportType'])} className={input}>
              <option value="per_shift">1出勤あたり</option>
              <option value="monthly">月額</option>
            </select>
            <input type="number" min={0} step={1} inputMode="numeric" value={tAmount}
              onChange={e => setTAmount(e.target.value)} placeholder="0" className={`${input} w-28`} />
          </div>
        </div>
        <div className="flex gap-2 ml-auto">
          <button type="button" onClick={onCancel}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">キャンセル</button>
          <button type="submit" disabled={saving}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
            {saving ? '保存中...' : '保存'}
          </button>
        </div>
      </div>
    </form>
  )
}

// ─── 発行したログイン情報（この画面でしか表示しない）────────────
function IssuedCard({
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
