/**
 * Repository danh mục thuốc — tách riêng khỏi clinic.ts (đã dài).
 *
 * - `listMedicines()` (clinic.ts cũ) chỉ trả active == true cho màn kê đơn.
 * - `listAllMedicines()` trả cả ngừng dùng cho màn quản trị.
 * - Ghi danh mục chỉ owner/doctor (Rules là nguồn quyền cuối cùng).
 */

import {
  addDoc,
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { getFirebaseClient } from '../firebaseClient'
import { normalizeSearchName } from '../validators/clinical'
import { normalizeMedicineUnit } from '../validators/medicine'
import type { Medicine } from '../../types/firestore'
import { ClinicError, type MedicineWithId } from './clinic'

export interface MedicineInput {
  name: string
  activeIngredient: string
  unit: string
  defaultDosage: string
  defaultFrequency: string
  defaultInstruction: string
  defaultEye?: Medicine['defaultEye'] | null
  defaultDurationDays?: number | null
  defaultQuantity?: number | null
  needsReview?: boolean
  legacyRawUsage?: string
  legacyMedicineId?: string | null
  searchKeywords?: string[]
  active: boolean
}

function mapError(error: unknown): ClinicError {
  if (error instanceof ClinicError) return error
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : ''
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return new ClinicError(
      'offline',
      'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.',
    )
  }
  if (code === 'permission-denied') {
    return new ClinicError(
      'permission_denied',
      'Bị từ chối quyền truy cập. Chỉ owner/doctor được sửa danh mục thuốc.',
    )
  }
  return new ClinicError('unknown', 'Không thực hiện được. Vui lòng thử lại.')
}

function currentUid(): string {
  const user = getFirebaseClient().auth.currentUser
  if (!user) {
    throw new ClinicError(
      'not_authenticated',
      'Cần đăng nhập tài khoản staff để thao tác.',
    )
  }
  return user.uid
}

/** Toàn bộ danh mục, kể cả ngừng dùng. Single-field index nameNormalized. */
export async function listAllMedicines(): Promise<MedicineWithId[]> {
  const { db } = getFirebaseClient()
  try {
    const snapshot = await getDocs(
      query(collection(db, 'medicines'), orderBy('nameNormalized', 'asc')),
    )
    return snapshot.docs.map(
      (item) => ({ ...(item.data() as Medicine), id: item.id }),
    )
  } catch (error) {
    throw mapError(error)
  }
}

export async function createMedicine(
  input: MedicineInput,
): Promise<MedicineWithId> {
  const { db } = getFirebaseClient()
  const uid = currentUid()
  try {
    const data = {
      ...input,
      defaultEye: input.defaultEye ?? null,
      defaultDurationDays: input.defaultDurationDays ?? null,
      defaultQuantity: input.defaultQuantity ?? null,
      needsReview: input.needsReview ?? false,
      legacyRawUsage: input.legacyRawUsage ?? '',
      legacyMedicineId: input.legacyMedicineId ?? null,
      searchKeywords: input.searchKeywords ?? [],
      name: input.name.trim(),
      nameNormalized: normalizeSearchName(input.name),
      activeIngredient: input.activeIngredient.trim(),
      unit: normalizeMedicineUnit(input.unit),
      defaultDosage: input.defaultDosage.trim(),
      defaultFrequency: input.defaultFrequency.trim(),
      defaultInstruction: input.defaultInstruction.trim(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    }
    const created = await addDoc(collection(db, 'medicines'), data)
    return { ...(data as unknown as Medicine), id: created.id }
  } catch (error) {
    throw mapError(error)
  }
}

export async function updateMedicine(
  id: string,
  patch: Partial<MedicineInput>,
): Promise<void> {
  const { db } = getFirebaseClient()
  const uid = currentUid()
  try {
    const data: Record<string, unknown> = {
      ...patch,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    }
    if (patch.name !== undefined) {
      data.name = patch.name.trim()
      data.nameNormalized = normalizeSearchName(patch.name)
    }
    if (patch.unit !== undefined) data.unit = normalizeMedicineUnit(patch.unit)
    if (patch.activeIngredient !== undefined) {
      data.activeIngredient = patch.activeIngredient.trim()
    }
    if (patch.defaultDosage !== undefined) {
      data.defaultDosage = patch.defaultDosage.trim()
    }
    if (patch.defaultFrequency !== undefined) {
      data.defaultFrequency = patch.defaultFrequency.trim()
    }
    if (patch.defaultInstruction !== undefined) {
      data.defaultInstruction = patch.defaultInstruction.trim()
    }
    await updateDoc(doc(db, 'medicines', id), data)
  } catch (error) {
    throw mapError(error)
  }
}

export async function setMedicineActive(
  id: string,
  active: boolean,
): Promise<void> {
  await updateMedicine(id, { active })
}
