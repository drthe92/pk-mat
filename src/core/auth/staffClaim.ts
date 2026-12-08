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

/** Chỉ owner/doctor được sửa danh mục thuốc (Rules là nguồn quyền cuối). */
export async function currentUserCanEditMedicines(): Promise<boolean> {
  try {
    const { auth } = getFirebaseClient()
    const user = auth.currentUser
    if (!user) return false
    const token = await user.getIdTokenResult()
    const role = token.claims.role
    return (
      token.claims.staff === true && (role === 'owner' || role === 'doctor')
    )
  } catch {
    return false
  }
}
