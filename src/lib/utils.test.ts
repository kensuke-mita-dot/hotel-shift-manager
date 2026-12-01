import { describe, it, expect } from 'vitest'
import { kindFullLabel } from './shift-kinds'
import { parseFacilityParam, toggleFacilityParam, inFacilitySelection, shiftMonth } from './utils'

describe('施設の複数選択', () => {
  it('all・未指定は全施設（空配列）', () => {
    expect(parseFacilityParam('all')).toEqual([])
    expect(parseFacilityParam(undefined)).toEqual([])
    expect(parseFacilityParam('BHJ,MAHT')).toEqual(['BHJ', 'MAHT'])
  })
  it('押すたびに足す／外す。全部外れたら全施設', () => {
    expect(toggleFacilityParam('all', 'BHJ')).toBe('BHJ')
    expect(toggleFacilityParam('BHJ', 'MAHT')).toBe('BHJ,MAHT')
    expect(toggleFacilityParam('BHJ,MAHT', 'BHJ')).toBe('MAHT')
    expect(toggleFacilityParam('MAHT', 'MAHT')).toBe('all')
    expect(toggleFacilityParam('BHJ,MAHT', 'all')).toBe('all')
  })
  it('全施設なら何でも含む', () => {
    expect(inFacilitySelection([], 'BHJ')).toBe(true)
    expect(inFacilitySelection(['BHJ'], 'MAHT')).toBe(false)
  })
})

describe('月の移動', () => {
  it('年をまたいで前後に送れる', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
    expect(shiftMonth('2026-05', 0)).toBe('2026-05')
  })
})

describe('勤務の正式な呼び名', () => {
  const slots = [{ id: '1', facility_id: 'BHJ', key: 'morning', label: '朝', start_time: '08:00', end_time: '16:00', min_staff: 1, sort: 1 }] as never
  it('枠は「〜勤」、そのほかは決まった呼び名', () => {
    expect(kindFullLabel('morning', slots)).toBe('朝勤')
    expect(kindFullLabel('both', slots)).toBe('朝夕（通し）')
    expect(kindFullLabel('custom', slots)).toBe('浮き')
    expect(kindFullLabel('base', slots)).toBe('基本')
    expect(kindFullLabel('off', slots)).toBe('休み')
    expect(kindFullLabel('paid_leave', slots)).toBe('有給')
  })
})
