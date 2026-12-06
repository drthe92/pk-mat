/**
 * Kiểm tra Custom Claim `staff: true` của phiên hiện tại.
 * Dùng để ẩn nút nhạy cảm trên UI; Rules vẫn là nguồn quyền cuối cùng.
 */

import { getFirebaseClient } from '../firebaseClient'

export async function currentUserIsStaff(): Promise<boolean> {
  try {
    const { auth } = getFirebaseClient()
    const user = auth.currentUser
    if (!user) return false
    const token = await user.getIdTokenResult()
    return token.claims.staff === true
  } catch {
    return false
  }
}
