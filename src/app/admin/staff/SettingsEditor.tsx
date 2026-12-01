'use client'

import { useState } from 'react'
import { defaultWage } from '@/lib/pay'
import type { StaffListItem, StaffPayInfo } from '@/app/actions/staff'
import type { Facility } from '@/types'

// ─── 所属施設・時給・交通費の編集 ─────────────────────────────
export function SettingsEditor({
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
