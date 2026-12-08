/**
 * Repository Khúc xạ + Kê đơn kính + Token QR — toàn bộ Firestore nằm ở đây.
 * UI không gọi thẳng SDK.
 *
 * Quyết định đã chốt:
 * - `refractions/{encounterId}` tách document riêng khỏi encounter để KTV khúc
 *   xạ và bác sĩ không đè nhau (design-neon §7).
 * - Optimistic locking mềm: `version` +1 mỗi lần lưu; lệch báo "Hồ sơ vừa được
 *   sửa, tải bản mới". ONLINE-ONLY: mất mạng là dừng, không xếp hàng ghi.
 * - QR dùng capability link `share_tokens/{tokenId}`; token 256-bit base64url,
 *   mặc định 30 ngày, đơn kính in có thể chọn 90 ngày.
 * - Token chỉ chứa URL `.../#/lookup?t=<tokenId>` — không có PII trong URL.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore'
import { getFirebaseClient } from '../firebaseClient'
import { buildSharePayload } from '../lookup/sharePayload'
import {
  groupRefractionsByEncounter,
  hasFinalRxData,
  hasOldRxData,
  mergeEncounterRefractions,
} from '../refraction/merge'
import { isLensType } from '../validators/refraction'
import {
  ClinicError,
  getPrescription,
  VERSION_CONFLICT_MESSAGE,
  type EncounterWithId,
} from './clinic'
import type {
  ClinicInfo,
  ContactLensSpec,
  FinalRefraction,
  IsoDate,
  LensType,
  ObjectiveRefraction,
  OldRefraction,
  Refraction,
  ShareToken,
  ShareTokenHistoryItem,
  ShareTokenPayload,
  SubjectiveRefraction,
  WithId,
} from '../../types/firestore'

export type RefractionWithId = WithId<Refraction>
export type ShareTokenWithId = WithId<ShareToken>

export const DEFAULT_TOKEN_DAYS = 30
export const MAX_TOKEN_DAYS = 90
export const TOKEN_TTL_OPTIONS = [7, 30, 90] as const
export type TokenTtlDays = (typeof TOKEN_TTL_OPTIONS)[number]
const MAX_HISTORY = 20
/** 32 byte = 256 bit → base64url 43 ký tự. */
const TOKEN_BYTES = 32
const ACTIVE_TOKEN_SCAN = 20

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPermissionDenied(error: unknown): boolean {
  return (
    isRecord(error) && (error as { code?: unknown }).code === 'permission-denied'
  )
}

function isOfflineError(error: unknown): boolean {
  if (!isRecord(error)) return false
  const code = (error as { code?: unknown }).code
  return code === 'unavailable' || code === 'deadline-exceeded'
}

function mapFirestoreError(error: unknown): ClinicError {
  if (error instanceof ClinicError) return error
  if (isOfflineError(error)) {
    return new ClinicError(
      'offline',
      'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.',
    )
  }
  if (isPermissionDenied(error)) {
    return new ClinicError(
      'permission_denied',
      'Bị từ chối quyền truy cập. Kiểm tra tài khoản staff rồi thử lại.',
    )
  }
  return new ClinicError('unknown', 'Không thực hiện được. Vui lòng thử lại.')
}

function currentUser() {
  const { auth } = getFirebaseClient()
  const user = auth.currentUser
  if (!user) {
    throw new ClinicError(
      'not_authenticated',
      'Cần đăng nhập tài khoản staff để thao tác.',
    )
  }
  return user
}

/* ------------------------------------------------------------------ */
/* Đọc / lưu khúc xạ                                                   */
/* ------------------------------------------------------------------ */

export async function getRefraction(
  encounterId: string,
): Promise<RefractionWithId | null> {
  const { db } = getFirebaseClient()
  try {
    // Fast-path: ca live chỉ tốn đúng 1 read.
    const snapshot = await getDoc(doc(db, 'refractions', encounterId))
    if (snapshot.exists()) {
      return { ...(snapshot.data() as Refraction), id: snapshot.id }
    }

    // Fallback: 7 doc migrate dùng id rx_<hex>, gộp theo encounterId.
    const legacy = await getDocs(
      query(
        collection(db, 'refractions'),
        where('encounterId', '==', encounterId),
        limit(10),
      ),
    )
    if (legacy.empty) return null
    return mergeEncounterRefractions(
      encounterId,
      legacy.docs.map((item) => ({
        ...(item.data() as Refraction),
        id: item.id,
      })),
    )
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

/**
 * Đơn kính gần nhất của bệnh nhân — chỉ trả lượt có Final Rx thật.
 * Quét 15 doc gần nhất (index patientId ASC + visitDate DESC), gộp theo
 * encounterId nên 1–3 doc migrate của cùng lượt không bị tính thành nhiều lượt.
 */
export async function getOldRx(
  patientId: string,
  excludeEncounterId?: string,
): Promise<RefractionWithId | null> {
  const { db } = getFirebaseClient()
  try {
    const snapshot = await getDocs(
      query(
        collection(db, 'refractions'),
        where('patientId', '==', patientId),
        orderBy('visitDate', 'desc'),
        limit(15),
      ),
    )
    const docs = snapshot.docs.map((item) => ({
      ...(item.data() as Refraction),
      id: item.id,
    }))
    const merged = [...groupRefractionsByEncounter(docs)]
      .filter(([encounterId]) => encounterId !== excludeEncounterId)
      .map(([encounterId, group]) =>
        mergeEncounterRefractions(encounterId, group),
      )
      .filter((item) => item !== null)
      .sort(
        (a, b) =>
          b.visitDate.localeCompare(a.visitDate) || a.id.localeCompare(b.id),
      )
    return merged.find((item) => hasFinalRxData(item.finalRx)) ?? null
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

/** Lịch sử tóm tắt tối đa 20 lần có khúc xạ, trước lượt hiện tại. */
export async function listRxHistory(
  patientId: string,
  beforeVisitDate: IsoDate,
  max = MAX_HISTORY,
): Promise<ShareTokenHistoryItem[]> {
  const { db } = getFirebaseClient()
  try {
    // Mỗi lượt có thể có tới 3 doc migrate → quét rộng hơn max nhưng có trần.
    const scanLimit = Math.min(max * 3 + 5, 60)
    const snapshot = await getDocs(
      query(
        collection(db, 'refractions'),
        where('patientId', '==', patientId),
        orderBy('visitDate', 'desc'),
        limit(scanLimit),
      ),
    )
    const docs = snapshot.docs
      .map((item) => ({
        ...(item.data() as Refraction),
        id: item.id,
      }))
      .filter((item) => item.visitDate < beforeVisitDate)

    const merged = [...groupRefractionsByEncounter(docs)]
      .map(([encounterId, group]) =>
        mergeEncounterRefractions(encounterId, group),
      )
      .filter((item) => item !== null)
      .sort(
        (a, b) =>
          b.visitDate.localeCompare(a.visitDate) || a.id.localeCompare(b.id),
      )

    // Một lượt chỉ xuất hiện một lần; ngày trùng giữ bản gộp đầu tiên.
    const seenDates = new Set<IsoDate>()
    const refractions: typeof merged = []
    for (const item of merged) {
      if (seenDates.has(item.visitDate)) continue
      seenDates.add(item.visitDate)
      refractions.push(item)
      if (refractions.length >= max) break
    }
    if (refractions.length === 0) return []

    // Chẩn đoán nằm ở encounters; ưu tiên ghép theo encounterId, fallback ngày.
    const diagnosisByEncounter = new Map<string, string[]>()
    const diagnosisByVisit = new Map<string, string[]>()
    try {
      const encounters = await getDocs(
        query(
          collection(db, 'encounters'),
          where('patientId', '==', patientId),
          orderBy('visitDate', 'desc'),
          limit(scanLimit),
        ),
      )
      for (const item of encounters.docs) {
        const data = item.data() as { visitDate?: string; diagnoses?: unknown }
        const list = Array.isArray(data.diagnoses) ? data.diagnoses : []
        const names = list
          .map((diagnosis) =>
            typeof diagnosis === 'object' &&
            diagnosis !== null &&
            'name' in diagnosis
              ? String((diagnosis as { name?: unknown }).name ?? '').trim()
              : '',
          )
          .filter((name) => name !== '')
        diagnosisByEncounter.set(item.id, names)
        diagnosisByVisit.set(data.visitDate ?? '', names)
      }
    } catch {
      // Không đọc được encounters thì vẫn trả lịch sử khúc xạ, diagnoses rỗng.
    }

    return refractions.map((item) => ({
      visitDate: item.visitDate,
      diagnoses:
        diagnosisByEncounter.get(item.encounterId) ??
        diagnosisByVisit.get(item.visitDate) ??
        [],
      finalRx: hasFinalRxData(item.finalRx) ? item.finalRx : null,
      lensType: item.lensType ?? null,
    }))
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

export interface RefractionSaveInput {
  patientId: string
  visitDate: IsoDate
  oldRx: OldRefraction
  objective: ObjectiveRefraction | null
  subjective?: SubjectiveRefraction | null
  finalRx: FinalRefraction
  lensType: LensType
  lensTypeNote?: string
  contactLensSpec?: ContactLensSpec | null
  instructions: string
}

/**
 * Ghi `refractions/{encounterId}` với optimistic locking mềm — Canonize-on-write.
 * `baseVersion = 0` khi chưa có document; lưu lần đầu tạo `version = 1`.
 * Ca migrate chưa có doc chuẩn: lần lưu đầu tạo doc gộp tại encounterId,
 * KHÔNG sửa/xóa các doc `rx_...` gốc. Các lần sau update như luồng cũ.
 * ONLINE-ONLY: đọc/ghi phải tới được server; mất mạng trả lỗi ngay.
 */
export async function saveRefraction(
  encounterId: string,
  data: RefractionSaveInput,
  baseVersion: number,
): Promise<RefractionWithId> {
  const user = currentUser()
  const { db } = getFirebaseClient()
  const refractionRef = doc(db, 'refractions', encounterId)
  const encounterRef = doc(db, 'encounters', encounterId)

  // Q1=1A: không cho ghi doc chuẩn với lensType null/rỗng.
  if (!isLensType(data.lensType)) {
    throw new ClinicError(
      'invalid_input',
      'Bắt buộc chọn loại tròng trước khi lưu.',
    )
  }

  let existing: Refraction | null = null
  try {
    const snapshot = await getDoc(refractionRef)
    if (snapshot.exists()) existing = snapshot.data() as Refraction
  } catch (error) {
    throw mapFirestoreError(error)
  }

  const serverVersion = existing
    ? typeof existing.version === 'number'
      ? existing.version
      : 1
    : 0
  // Chỉ kiểm tra version khi doc chuẩn đã tồn tại. View gộp migrate mang
  // version của doc rx_... nên không dùng để chặn lần canonize đầu tiên.
  if (existing && serverVersion !== baseVersion) {
    throw new ClinicError('version_conflict', VERSION_CONFLICT_MESSAGE)
  }

  const nextVersion = existing ? serverVersion + 1 : 1
  const payload = {
    encounterId,
    patientId: data.patientId,
    visitDate: data.visitDate,
    version: nextVersion,
    oldRx: data.oldRx,
    objective: data.objective,
    subjective: data.subjective ?? null,
    finalRx: data.finalRx,
    lensType: data.lensType,
    lensTypeNote: data.lensTypeNote?.trim() ?? '',
    contactLensSpec: data.contactLensSpec ?? null,
    instructions: data.instructions.trim(),
    optometristUid: user.uid,
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  }

  const write = existing
    ? updateDoc(refractionRef, payload)
    : setDoc(refractionRef, {
        ...payload,
        createdAt: serverTimestamp(),
      })

  try {
    await write
  } catch (error) {
    throw mapFirestoreError(error)
  }

  // Cập nhật cờ hiển thị; không đụng version encounter để saveEncounter không lệch.
  try {
    await updateDoc(encounterRef, {
      hasRefraction: true,
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    })
  } catch (error) {
    // Khúc xạ đã lưu; lỗi cờ không được làm mất dữ liệu.
    console.warn('[refraction] Không cập nhật được hasRefraction', error)
  }

  const now = new Date()
  return {
    ...(existing ?? {
      encounterId,
      patientId: data.patientId,
      visitDate: data.visitDate,
      createdAt: Timestamp.fromDate(now),
    }),
    ...payload,
    version: nextVersion,
    optometristUid: user.uid,
    updatedAt: Timestamp.fromDate(now),
    updatedBy: user.uid,
    id: encounterId,
  } as RefractionWithId
}

/* ------------------------------------------------------------------ */
/* Share token + QR                                                    */
/* ------------------------------------------------------------------ */

/**
 * Sinh tokenId 256-bit bằng `crypto.getRandomValues`, mã hóa base64url.
 * 32 byte → 43 ký tự, khớp Rules `^[A-Za-z0-9_-]{32,}$`.
 */
export function generateTokenId(bytes = TOKEN_BYTES): string {
  const buffer = new Uint8Array(bytes)
  crypto.getRandomValues(buffer)
  let binary = ''
  for (const byte of buffer) binary += String.fromCharCode(byte)
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

export interface CreateShareTokenResult {
  tokenId: string
  expiresAt: Timestamp
  ttlDays: TokenTtlDays
  /** true nếu cập nhật token còn hạn của lượt khám này. */
  reused: boolean
}

/** Chỉ nhận 7/30/90 ngày; giá trị khác quy về mốc gần nhất. */
function normalizeTtlDays(daysValid: number): TokenTtlDays {
  if (!Number.isFinite(daysValid)) return DEFAULT_TOKEN_DAYS
  const days = Math.round(daysValid)
  if (days <= 7) return 7
  if (days <= 30) return 30
  return MAX_TOKEN_DAYS
}

function isTokenStillValid(data: ShareToken | Record<string, unknown>): boolean {
  const expiresAt = (data as { expiresAt?: unknown }).expiresAt
  return (
    expiresAt instanceof Timestamp && expiresAt.toMillis() > Date.now()
  )
}

/**
 * Tạo mới hoặc cập nhật token CÒN HẠN của lượt khám.
 * Token đã hết hạn hoặc bị thu hồi KHÔNG bao giờ được gia hạn lại: luôn sinh
 * tokenId 256-bit mới. `daysValid`: 7/30/90 (mặc định 30).
 */
export async function createShareToken(
  encounterId: string,
  patientId: string,
  payload: ShareTokenPayload,
  daysValid: number = DEFAULT_TOKEN_DAYS,
): Promise<CreateShareTokenResult> {
  const user = currentUser()
  const { db } = getFirebaseClient()
  const ttlDays = normalizeTtlDays(daysValid)
  const expiresAt = Timestamp.fromMillis(
    Date.now() + ttlDays * 24 * 60 * 60 * 1000,
  )

  let existingId: string | null = null
  try {
    const snapshot = await getDocs(
      query(
        collection(db, 'share_tokens'),
        where('encounterId', '==', encounterId),
        where('revoked', '==', false),
        limit(ACTIVE_TOKEN_SCAN),
      ),
    )
    // Lọc hạn ở client: token hết hạn (dù chưa thu hồi) phải bị bỏ qua.
    existingId =
      snapshot.docs.find((item) =>
        isTokenStillValid(item.data() as ShareToken),
      )?.id ?? null
  } catch (error) {
    throw mapFirestoreError(error)
  }

  if (existingId) {
    try {
      await updateDoc(doc(db, 'share_tokens', existingId), {
        patientId,
        encounterId,
        expiresAt,
        revoked: false,
        payload,
        ttlDays,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
        extendedAt: serverTimestamp(),
        extendedBy: user.uid,
      })
      return { tokenId: existingId, expiresAt, ttlDays, reused: true }
    } catch (error) {
      throw mapFirestoreError(error)
    }
  }

  const tokenId = generateTokenId()
  try {
    await setDoc(doc(db, 'share_tokens', tokenId), {
      patientId,
      encounterId,
      expiresAt,
      revoked: false,
      createdAt: serverTimestamp(),
      createdBy: user.uid,
      payload,
      ttlDays,
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
      extendedAt: null,
      extendedBy: null,
      revokedAt: null,
      revokedBy: null,
    })
  } catch (error) {
    throw mapFirestoreError(error)
  }
  return { tokenId, expiresAt, ttlDays, reused: false }
}

/** Token còn hạn của lượt khám (null nếu chưa có/hết hạn/đã thu hồi). */
export async function getActiveShareToken(
  encounterId: string,
): Promise<ShareTokenWithId | null> {
  const { db } = getFirebaseClient()
  try {
    const snapshot = await getDocs(
      query(
        collection(db, 'share_tokens'),
        where('encounterId', '==', encounterId),
        where('revoked', '==', false),
        limit(ACTIVE_TOKEN_SCAN),
      ),
    )
    const docItem = snapshot.docs.find((item) =>
      isTokenStillValid(item.data() as ShareToken),
    )
    return docItem
      ? { ...(docItem.data() as ShareToken), id: docItem.id }
      : null
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

/**
 * Tạo/gia hạn token từ dữ liệu đã lưu (dùng ở Dashboard, không cần mở form).
 * Trả tokenId để UI tự ghép URL `.../#/lookup?t=<tokenId>`.
 */
export async function createShareLinkForEncounter(
  encounter: EncounterWithId,
  daysValid: number = DEFAULT_TOKEN_DAYS,
): Promise<CreateShareTokenResult> {
  const [refraction, prescription, history] = await Promise.all([
    getRefraction(encounter.id).catch(() => null),
    getPrescription(encounter.id).catch(() => null),
    listRxHistory(encounter.patientId, encounter.visitDate, MAX_HISTORY).catch(
      () => [],
    ),
  ])
  const oldRx = refraction?.oldRx ?? null
  const finalRx = refraction?.finalRx ?? null
  const payload = buildSharePayload({
    encounter,
    oldRx: hasOldRxData(oldRx) ? oldRx : null,
    objective: refraction?.objective ?? null,
    subjective: refraction?.subjective ?? null,
    contactLensSpec: refraction?.contactLensSpec ?? null,
    finalRx: hasFinalRxData(finalRx) ? finalRx : null,
    lensType: refraction?.lensType ?? null,
    lensTypeNote: refraction?.lensTypeNote ?? '',
    instructions: refraction?.instructions ?? '',
    prescriptionItems: prescription?.items ?? [],
    generalAdvice: prescription?.generalAdvice ?? '',
    history,
  })
  return createShareToken(
    encounter.id,
    encounter.patientId,
    payload,
    daysValid,
  )
}

/** Thu hồi token — link chết tức thì (Rules đọc `revoked == false`). */
export async function revokeToken(tokenId: string): Promise<void> {
  const user = currentUser()
  const { db } = getFirebaseClient()
  try {
    await updateDoc(doc(db, 'share_tokens', tokenId), {
      revoked: true,
      revokedAt: serverTimestamp(),
      revokedBy: user.uid,
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    })
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

/** Tiêu đề phòng khám trên giấy in — đọc `clinic_config/schedule.clinicInfo`. */
export async function getClinicInfo(): Promise<ClinicInfo | null> {
  const { db } = getFirebaseClient()
  try {
    const snapshot = await getDoc(doc(db, 'clinic_config', 'schedule'))
    if (!snapshot.exists()) return null
    const info = snapshot.data().clinicInfo as ClinicInfo | undefined
    return info ?? null
  } catch (error) {
    throw mapFirestoreError(error)
  }
}
