/**
 * Seed tài khoản staff trên Firebase Auth Emulator (chỉ dùng DEV).
 *
 * Chạy sau khi `npm run emu` đã bật Auth Emulator ở :9099:
 *   npm run seed:emulator
 *
 * Có thể override bằng biến môi trường:
 *   SEED_STAFF_EMAIL, SEED_STAFF_PASSWORD, SEED_STAFF_UID
 *   VITE_FIREBASE_AUTH_EMULATOR_HOST (mặc định 127.0.0.1:9099)
 *
 * Tài khoản được gán Custom Claim { staff: true, role: "owner" } để khớp
 * helper isStaff()/hasRole() trong firestore.rules. Không dùng cho production.
 */

const projectId =
  process.env.VITE_FIREBASE_PROJECT_ID ||
  process.env.GCLOUD_PROJECT ||
  'demo-pk-mat'
const authHost =
  process.env.VITE_FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'
const apiKey = process.env.VITE_FIREBASE_API_KEY || 'demo-api-key'
const email = process.env.SEED_STAFF_EMAIL || 'bacsi@pk-mat.local'
const password = process.env.SEED_STAFF_PASSWORD || 'CauVongMat2026!@#'
const localId = process.env.SEED_STAFF_UID || 'staff-owner'

const baseUrl = `http://${authHost}/identitytoolkit.googleapis.com/v1`

async function post(path, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(`${baseUrl}${path}?key=${apiKey}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  const json = await response.json().catch(() => ({}))
  return { ok: response.ok, status: response.status, json }
}

function decodeClaims(idToken) {
  const payload = idToken.split('.')[1]
  if (!payload) return null
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
}

async function main() {
  if (password.length < 16) {
    throw new Error('SEED_STAFF_PASSWORD phải dài tối thiểu 16 ký tự.')
  }

  console.log(`[seed] Auth Emulator: ${authHost} (project ${projectId})`)

  // Auth Emulator coi "Bearer owner" là quyền admin cục bộ. batchCreate hỗ
  // trợ rawPassword + customAttributes nên seed được claim staff ngay.
  const create = await post(
    `/projects/${projectId}/accounts:batchCreate`,
    {
      allowOverwrite: true,
      users: [
        {
          localId,
          email,
          rawPassword: password,
          customAttributes: JSON.stringify({ staff: true, role: 'owner' }),
        },
      ],
    },
    'owner',
  )
  if (!create.ok) {
    throw new Error(
      `Không tạo được user: ${create.json?.error?.message ?? create.status}`,
    )
  }

  const signIn = await post('/accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  })
  if (!signIn.ok || !signIn.json.idToken) {
    throw new Error(
      `User đã tạo nhưng đăng nhập thử thất bại: ${
        signIn.json?.error?.message ?? signIn.status
      }`,
    )
  }

  const claims = decodeClaims(signIn.json.idToken)
  if (claims?.staff !== true) {
    throw new Error('Đăng nhập được nhưng token thiếu claim staff:true.')
  }

  console.log('[seed] Đã tạo/cập nhật tài khoản staff:')
  console.log(`  email:    ${email}`)
  console.log(`  uid:      ${localId}`)
  console.log(`  claims:   staff=${claims.staff}, role=${claims.role}`)
  console.log(
    '  password: dùng SEED_STAFF_PASSWORD (mặc định xem README) — tối thiểu 16 ký tự',
  )
}

main().catch((error) => {
  console.error(`[seed] Lỗi: ${error.message}`)
  console.error(
    '[seed] Kiểm tra Auth Emulator đã chạy chưa: npm run emu (cổng 9099).',
  )
  process.exitCode = 1
})
