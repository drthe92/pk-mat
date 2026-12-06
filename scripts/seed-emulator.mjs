/**
 * Seed tài khoản staff trên Firebase Auth Emulator + `clinic_config/schedule`
 * trên Firestore Emulator (chỉ dùng DEV).
 *
 * Chạy sau khi `npm run emu` đã bật Auth :9099 và Firestore :8080:
 *   npm run seed:emulator
 *
 * Có thể override bằng biến môi trường:
 *   SEED_STAFF_EMAIL, SEED_STAFF_PASSWORD, SEED_STAFF_UID
 *   VITE_FIREBASE_AUTH_EMULATOR_HOST (mặc định 127.0.0.1:9099)
 *   FIRESTORE_EMULATOR_HOST (mặc định 127.0.0.1:8080)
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
const firestoreHost =
  process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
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

/* ----------------------- Firestore Emulator seed ----------------------- */

const str = (value) => ({ stringValue: value })
const int = (value) => ({ integerValue: String(value) })
const arr = (values) => ({ arrayValue: { values } })
const map = (fields) => ({ mapValue: { fields } })

function ranges(...items) {
  return arr(items.map(([start, end]) => map({ start: str(start), end: str(end) })))
}

const CLINIC_INFO = {
  name: 'Phòng khám Mắt Cầu Vồng',
  address:
    'Cụm Bông, Trang Liệt 3, Tổ dân phố Trang Hạ, Đồng Nguyên, Bắc Ninh',
  phone: '0973792103',
  hours: 'T2–T6 18–21h / T7–CN 8–11h & 14–17h',
  doctorTitle: 'BS CK1',
  doctorName: 'Ngô Hữu Thế',
}

const WEEKDAY_SLOTS = {
  1: ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30'],
  2: ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30'],
  3: ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30'],
  4: ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30'],
  5: ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30'],
  6: [
    '08:00', '08:30', '09:00', '09:30', '10:00', '10:30',
    '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
  ],
  7: [
    '08:00', '08:30', '09:00', '09:30', '10:00', '10:30',
    '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
  ],
}

function clinicScheduleDocument() {
  const weeklyHours = {
    0: ranges(['08:00', '11:00'], ['14:00', '17:00']),
    1: ranges(['18:00', '21:00']),
    2: ranges(['18:00', '21:00']),
    3: ranges(['18:00', '21:00']),
    4: ranges(['18:00', '21:00']),
    5: ranges(['18:00', '21:00']),
    6: ranges(['08:00', '11:00'], ['14:00', '17:00']),
  }
  const allowedSlotsByWeekday = Object.fromEntries(
    Object.entries(WEEKDAY_SLOTS).map(([key, slots]) => [
      key,
      arr(slots.map(str)),
    ]),
  )
  return {
    fields: {
      slotDurationMin: int(30),
      maxPatientsPerSlot: int(3),
      maxAdvanceDays: int(7),
      timezone: str('Asia/Ho_Chi_Minh'),
      weeklyHours: map(weeklyHours),
      allowedSlotsByWeekday: map(allowedSlotsByWeekday),
      clinicInfo: map({
        name: str(CLINIC_INFO.name),
        address: str(CLINIC_INFO.address),
        phone: str(CLINIC_INFO.phone),
        hours: str(CLINIC_INFO.hours),
        doctorTitle: str(CLINIC_INFO.doctorTitle),
        doctorName: str(CLINIC_INFO.doctorName),
      }),
      updatedAt: { timestampValue: new Date().toISOString() },
      updatedBy: str('seed-emulator'),
    },
  }
}

async function seedClinicConfig() {
  const fields = Object.keys(clinicScheduleDocument().fields)
  const mask = fields
    .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
    .join('&')
  const url =
    `http://${firestoreHost}/v1/projects/${projectId}` +
    `/databases/(default)/documents/clinic_config/schedule?${mask}`
  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      // Firestore Emulator coi "Bearer owner" là quyền admin cục bộ.
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify(clinicScheduleDocument()),
  })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(
      `Không ghi được clinic_config/schedule: ${response.status} ${text}`,
    )
  }
  console.log('[seed] Đã ghi clinic_config/schedule.clinicInfo:')
  console.log(`  name:   ${CLINIC_INFO.name}`)
  console.log(`  phone:  ${CLINIC_INFO.phone}`)
  console.log(`  doctor: ${CLINIC_INFO.doctorTitle} ${CLINIC_INFO.doctorName}`)
}

async function main() {
  if (password.length < 16) {
    throw new Error('SEED_STAFF_PASSWORD phải dài tối thiểu 16 ký tự.')
  }

  console.log(`[seed] Auth Emulator: ${authHost} (project ${projectId})`)
  console.log(`[seed] Firestore Emulator: ${firestoreHost}`)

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

  await seedClinicConfig()
}

main().catch((error) => {
  console.error(`[seed] Lỗi: ${error.message}`)
  console.error(
    '[seed] Kiểm tra Auth :9099 và Firestore :8080 đã chạy chưa: npm run emu.',
  )
  process.exitCode = 1
})
