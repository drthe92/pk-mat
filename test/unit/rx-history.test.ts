import { describe, expect, it } from 'vitest'
import {
  formatLastVisitLabel,
  historyRowsForDrawer,
} from '../../src/core/refraction/history'
import type { FinalRefraction, ShareTokenHistoryItem } from '../../src/types/firestore'

const finalRx: FinalRefraction = {
  od: { sph: -1, cyl: -0.5, axis: 90 },
  os: { sph: -2, cyl: -0.75, axis: 180 },
  addOd: null,
  addOs: null,
  pdFar: 62,
  pdNear: null,
  vaOd: '10/10',
  vaOs: '9/10',
}

function item(
  visitDate: string,
  diagnoses: string[],
  lensType: ShareTokenHistoryItem['lensType'] = 'SV_Glasses',
): ShareTokenHistoryItem {
  return { visitDate, diagnoses, finalRx, lensType }
}

describe('historyRowsForDrawer — drawer lịch sử khám cũ', () => {
  it('sắp ngày giảm dần, tối đa 5 lượt, đúng chẩn đoán chính + lensType', () => {
    const rows = historyRowsForDrawer([
      item('2026-01-10', ['Cận thị'], 'SV_Glasses'),
      item('2026-05-20', ['Loạn thị'], 'Progressive'),
      item('2026-03-15', ['Viêm kết mạc'], 'SV_Glasses'),
      item('2026-06-01', ['Cận thị', 'Khô mắt'], 'Myopia_Control'),
      item('2026-02-01', ['Lão thị'], 'Bifocal'),
      item('2026-04-05', ['Viễn thị'], 'SV_Glasses'),
    ])

    expect(rows).toHaveLength(5)
    expect(rows.map((row) => row.visitDate)).toEqual([
      '2026-06-01',
      '2026-05-20',
      '2026-04-05',
      '2026-03-15',
      '2026-02-01',
    ])
    expect(rows[0].diagnosis).toBe('Cận thị')
    expect(rows[0].lensType).toBe('Myopia_Control')
    expect(rows[1].diagnosis).toBe('Loạn thị')
    expect(rows[1].lensType).toBe('Progressive')
    expect(rows[0].finalRx?.od.sph).toBe(-1)
  })

  it('không có chẩn đoán/lensType → chuỗi rỗng và null, không crash', () => {
    const rows = historyRowsForDrawer([
      { visitDate: '2026-01-01', diagnoses: [], finalRx: null },
    ])
    expect(rows[0].diagnosis).toBe('')
    expect(rows[0].lensType).toBeNull()
    expect(rows[0].finalRx).toBeNull()
  })
})

describe('formatLastVisitLabel — danh sách trùng SĐT', () => {
  it('có ngày → format; null → chưa khám; undefined → chưa tải', () => {
    const formatDate = (value: string) => `ngày ${value}`
    expect(formatLastVisitLabel('2026-06-01', formatDate)).toBe(
      'ngày 2026-06-01',
    )
    expect(formatLastVisitLabel(null, formatDate)).toBe('Chưa khám lần nào')
    expect(formatLastVisitLabel(undefined, formatDate)).toBe('—')
  })
})
