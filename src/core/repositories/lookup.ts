/**
 * Repository Cổng tra cứu — toàn bộ Firestore của `/lookup` nằm ở đây.
 *
 * Nguyên tắc bắt buộc:
 * - Chỉ `getDoc('share_tokens', tokenId)`; TUYỆT ĐỐI không `list/query`
 *   collection này từ phía anonymous (Rules cấm để chống vét token).
 * - Danh sách token đang hoạt động của một lượt khám chỉ dành cho staff
 *   (query `encounterId` + `revoked == false`).
 * - ONLINE-ONLY: không đọc cache/offline persistence.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore'
import { getFirebaseClient } from '../firebaseClient'
import {
  LOOKUP_MESSAGES,
  SHARE_TOKEN_PATTERN,
  classifyShareTokenStatus,
  lookupMessage,
  type ShareTokenLookupState,
} from '../lookup/tokenStatus'
import type { ShareToken, WithId } from '../../types/firestore'

export type LookupTokenWithId = WithId<ShareToken>

export interface ShareTokenLookupResult {
  state: ShareTokenLookupState
  /** Chỉ có khi `state === 'active'`. */
  token: LookupTokenWithId | null
  /** Thông báo tiếng Việt đã lọc, không lộ chi tiết nội bộ. */
  message: string
}

const ACTIVE_TOKEN_SCAN = 20

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPermissionDenied(error: unknown): boolean {
  return isRecord(error) && error.code === 'permission-denied'
}

function isOfflineError(error: unknown): boolean {
  if (!isRecord(error)) return false
  return error.code === 'unavailable' || error.code === 'deadline-exceeded'
}

function errorState(error: unknown): ShareTokenLookupState {
  if (isPermissionDenied(error)) return 'denied'
  if (isOfflineError(error)) return 'offline'
  return 'error'
}

/**
 * Đọc đúng một token công khai. Trả trạng thái phân biệt khi đọc được
 * document; khi Rules từ chối (không tồn tại/hết hạn/thu hồi) trả `denied`
 * với thông báo chung — không thể và không nên phân biệt thêm từ phía client.
 */
export async function getShareToken(
  tokenId: string,
): Promise<ShareTokenLookupResult> {
  const id = tokenId.trim()
  if (!SHARE_TOKEN_PATTERN.test(id)) {
    return {
      state: 'not_found',
      token: null,
      message: LOOKUP_MESSAGES.not_found,
    }
  }

  const { db } = getFirebaseClient()
  try {
    const snapshot = await getDoc(doc(db, 'share_tokens', id))
    if (!snapshot.exists()) {
      return {
        state: 'not_found',
        token: null,
        message: lookupMessage('not_found'),
      }
    }

    const data = snapshot.data() as ShareToken
    const status = classifyShareTokenStatus(true, data)
    if (status !== 'active') {
      return { state: status, token: null, message: lookupMessage(status) }
    }
    return {
      state: 'active',
      token: { ...data, id: snapshot.id },
      message: '',
    }
  } catch (error) {
    const state = errorState(error)
    return { state, token: null, message: lookupMessage(state) }
  }
}

/**
 * Danh sách token CÒN HOẠT ĐỘNG của một lượt khám — chỉ staff gọi được
 * (Rules `allow list: if isStaff()`). Token hết hạn bị lọc ở client để không
 * hiện trong khối "Link đang hoạt động".
 */
export async function listEncounterShareTokens(
  encounterId: string,
): Promise<LookupTokenWithId[]> {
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
    return snapshot.docs
      .map((item) => ({ ...(item.data() as ShareToken), id: item.id }))
      .filter((item) => classifyShareTokenStatus(true, item) === 'active')
      .sort((a, b) => b.expiresAt.toMillis() - a.expiresAt.toMillis())
  } catch (error) {
    if (isPermissionDenied(error)) {
      throw new Error(
        'Cần đăng nhập tài khoản staff để xem link tra cứu của lượt khám.',
      )
    }
    if (isOfflineError(error)) {
      throw new Error('Tra cứu cần kết nối mạng.')
    }
    throw new Error('Không tải được danh sách link tra cứu. Vui lòng thử lại.')
  }
}
