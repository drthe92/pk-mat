/**
 * Quy tắc dựng/sửa `Diagnosis` ở form khám — thuần TS, test không cần DOM.
 *
 * - Chọn từ ICD-10: điền code + name + source = 'icd10' + icdVersion.
 * - Sửa code khác mã đang chọn: source = 'free-text', bỏ icdVersion.
 * - Chỉ sửa/bổ sung name: giữ nguyên code + source + icdVersion.
 * - Gõ tự do, không chọn mã: vẫn lưu được (code có thể rỗng).
 */

import type { Diagnosis } from '../../types/firestore'
import {
  ICD10_VERSION,
  type Icd10Suggestion,
} from '../search/icd10Search'

export function selectIcd10Diagnosis(
  diagnosis: Diagnosis,
  suggestion: Icd10Suggestion,
): Diagnosis {
  return {
    ...diagnosis,
    code: suggestion.code,
    name: suggestion.name,
    source: 'icd10',
    icdVersion: ICD10_VERSION,
  }
}

export function editDiagnosisCode(
  diagnosis: Diagnosis,
  value: string,
): Diagnosis {
  const sameCode =
    value.trim().toUpperCase() === diagnosis.code.trim().toUpperCase()
  if (sameCode) return { ...diagnosis, code: value }
  return { ...diagnosis, code: value, source: 'free-text', icdVersion: undefined }
}

export function editDiagnosisName(
  diagnosis: Diagnosis,
  value: string,
): Diagnosis {
  return { ...diagnosis, name: value }
}

/**
 * Bản ghi để ghi Firestore: bỏ dòng không có tên, trim code/name, và chỉ giữ
 * `icdVersion` khi source = 'icd10'. Không để field `undefined` trong mảng.
 */
export function diagnosesForPatch(
  diagnoses: readonly Diagnosis[],
): Diagnosis[] {
  const result: Diagnosis[] = []
  for (const item of diagnoses) {
    const name = item.name.trim()
    if (name === '') continue
    const next: Diagnosis = {
      code: item.code.trim(),
      name,
      eye: item.eye,
    }
    if (item.source) next.source = item.source
    if (item.source === 'icd10' && item.icdVersion) {
      next.icdVersion = item.icdVersion
    }
    result.push(next)
  }
  return result
}
