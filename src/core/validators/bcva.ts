/**
 * Đồng bộ BCVA từ Final Rx — quy tắc §3c (Neon reconcile).
 *
 * - Final Rx có VA khác rỗng: nếu ô BCVA đang trống HOẶC nguồn là `finalRx`
 *   → ghi đè và giữ nguồn `finalRx`.
 * - Nguồn là `manual` mà giá trị mới khác → KHÔNG ghi đè âm thầm (UI hiện badge
 *   "Khác đơn kính cuối" để bác sĩ chủ động bấm Đồng bộ).
 * - Final Rx rỗng → giữ nguyên BCVA hiện có.
 *
 * Hàm thuần TypeScript, không phụ thuộc Firestore/React để unit-test được.
 */

import type { VisualAcuity } from '../../types/firestore'

export interface BcvaSyncResult {
  va: VisualAcuity
  changed: boolean
}

type Side = 'od' | 'os'

const SIDES: readonly Side[] = ['od', 'os']

function bcKey(side: Side): 'bcOd' | 'bcOs' {
  return side === 'od' ? 'bcOd' : 'bcOs'
}

export function mergeBcvaFromFinalRx(
  current: VisualAcuity,
  finalRx: { vaOd: string; vaOs: string },
): BcvaSyncResult {
  const va: VisualAcuity = {
    ...current,
    bcVaSource: { ...current.bcVaSource },
  }
  let changed = false

  for (const side of SIDES) {
    const final = (side === 'od' ? finalRx.vaOd : finalRx.vaOs).trim()
    if (final === '') continue

    const key = bcKey(side)
    const isBlank = va[key].trim() === ''
    const isAuto = va.bcVaSource[side] === 'finalRx'
    if (!isBlank && !isAuto) continue

    if (va[key] !== final || va.bcVaSource[side] !== 'finalRx') {
      va[key] = final
      va.bcVaSource[side] = 'finalRx'
      changed = true
    }
  }

  return { va, changed }
}
