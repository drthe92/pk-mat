#!/usr/bin/env node
/**
 * seed-staff.mjs — gắn quyền staff cho MỘT tài khoản đã tạo sẵn trên Firebase
 * Authentication (production `pk-matcauvong-emr`) và seed cấu hình phòng khám.
 *
 * Việc script làm (idempotent, chạy lại được):
 *   1. Custom Claim `{ staff: true, role: "owner" }` cho `--uid`.
 *   2. `staff_users/{uid}`: email, displayName, role "owner", active true,
 *      createdAt (giữ nguyên nếu đã có), updatedAt.
 *   3. `clinic_config/schedule` với khung giờ chuẩn + clinicInfo CHỈ KHI doc
 *      chưa tồn tại — KHÔNG ghi đè cấu hình đang chạy.
 *
 * KHÔNG tạo user, KHÔNG tạo key, KHÔNG hard-code uid/email/key. User phải được
 * tạo trước ở Firebase Console → Authentication → Users → Add user
 * (Email/Password, mật khẩu ≥16 ký tự).
 *
 * CÁCH CHẠY (trên máy có quyền, key để NGOÀI repo):
 *   1) Tải service account key tạm:
 *        chmod 600 /tmp/opencode/pk-mat-service-account.json
 *   2a) Dùng biến môi trường (Application Default Credentials):
 *        GOOGLE_APPLICATION_CREDENTIALS=/tmp/opencode/pk-mat-service-account.json \
 *          node scripts/seed-staff.mjs --uid <UID> --email <email> --name "<Họ tên>"
 *   2b) Hoặc truyền thẳng file:
 *        node scripts/seed-staff.mjs --key /tmp/opencode/pk-mat-service-account.json \
 *          --uid <UID> --email <email> --name "<Họ tên>"
 *   Tùy chọn: --project <id> (mặc định pk-matcauvong-emr hoặc GCLOUD_PROJECT).
 *
 * SAU KHI CHẠY XONG — XÓA KEY NGAY:
 *   rm -f /tmp/opencode/pk-mat-service-account.json
 *   unset GOOGLE_APPLICATION_CREDENTIALS
 *   Kiểm tra: ls /tmp/opencode/*service-account*  (phải rỗng)
 *   Key này là quyền admin toàn project; không commit, không giữ lâu, không
 *   đặt trong thư mục repo.
 */

import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

const DEFAULT_PROJECT = 'pk-matcauvong-emr'

/* ----------------------------- Tham số CLI ----------------------------- */

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    if (!flag.startsWith('--')) continue
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`Thiếu giá trị cho ${flag}`)
    }
    args[flag.slice(2)] = value
    i += 1
  }
  return args
}

function usage() {
  console.log(
    'Dùng: node scripts/seed-staff.mjs --uid <UID> --email <email> --name "<Họ tên>" ' +
      '[--key <service-account.json>] [--project <id>]\n' +
      'Hoặc đặt GOOGLE_APPLICATION_CREDENTIALS thay cho --key.',
  )
}

/* ------------------------- Cấu hình phòng khám ------------------------- */

const CLINIC_INFO = {
  name: 'Phòng khám Mắt Cầu Vồng',
  address:
    'Cụm Bông, Trang Liệt 3, Tổ dân phố Trang Hạ, Đồng Nguyên, Bắc Ninh',
  phone: '0973792103',
  hours: 'T2–T6 18–21h / T7–CN 8–11h & 14–17h',
  doctorTitle: 'BS CK1',
  doctorName: 'Ngô Hữu Thế',
}

/** Slot 30 phút, key "1".."7" (1 = T2 … 7 = CN) — khớp Rules. */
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

/** weeklyHours dùng key 0..6 với 0 = Chủ nhật (khớp src/types). */
const WEEKLY_HOURS = {
  0: [{ start: '08:00', end: '11:00' }, { start: '14:00', end: '17:00' }],
  1: [{ start: '18:00', end: '21:00' }],
  2: [{ start: '18:00', end: '21:00' }],
  3: [{ start: '18:00', end: '21:00' }],
  4: [{ start: '18:00', end: '21:00' }],
  5: [{ start: '18:00', end: '21:00' }],
  6: [{ start: '08:00', end: '11:00' }, { start: '14:00', end: '17:00' }],
}

function clinicScheduleDocument() {
  return {
    slotDurationMin: 30,
    maxPatientsPerSlot: 3,
    maxAdvanceDays: 7,
    timezone: 'Asia/Ho_Chi_Minh',
    weeklyHours: WEEKLY_HOURS,
    allowedSlotsByWeekday: WEEKDAY_SLOTS,
    clinicInfo: CLINIC_INFO,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: 'seed-staff',
  }
}

/* -------------------------------- Main -------------------------------- */

async function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    usage()
    throw error
  }

  const { uid, email, name } = args
  if (!uid || !email || !name) {
    usage()
    throw new Error('Bắt buộc có --uid, --email và --name.')
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`Email không hợp lệ: ${email}`)
  }
  if (name.trim().length === 0 || name.length > 120) {
    throw new Error('Tên hiển thị phải từ 1 đến 120 ký tự.')
  }

  const projectId =
    args.project || process.env.GCLOUD_PROJECT || DEFAULT_PROJECT
  const keyPath = args.key || process.env.GOOGLE_APPLICATION_CREDENTIALS

  let app
  if (args.key) {
    const absoluteKey = resolve(args.key)
    if (!existsSync(absoluteKey)) {
      throw new Error(`Không thấy service account key: ${absoluteKey}`)
    }
    app = initializeApp({
      credential: cert(absoluteKey),
      projectId,
    })
  } else {
    // initializeApp() không credential sẽ dùng Application Default Credentials
    // (GOOGLE_APPLICATION_CREDENTIALS / gcloud auth application-default login).
    app = initializeApp({ projectId })
  }

  const credentialLabel = args.key
    ? `--key ${resolve(args.key)}`
    : keyPath
      ? 'GOOGLE_APPLICATION_CREDENTIALS'
      : 'ADC mặc định (gcloud auth application-default login)'
  console.log(`[seed-staff] Project: ${projectId}`)
  console.log(`[seed-staff] Credential: ${credentialLabel}`)

  const auth = getAuth(app)
  const db = getFirestore(app)

  // 1) Xác nhận user tồn tại và email khớp (tránh gắn nhầm UID).
  const user = await auth.getUser(uid).catch((error) => {
    throw new Error(
      `Không tìm thấy user ${uid}: ${error.message}. ` +
        'Tạo user ở Firebase Console → Authentication → Users trước.',
    )
  })
  if (user.email && user.email.toLowerCase() !== email.toLowerCase()) {
    throw new Error(
      `Email của user ${uid} là "${user.email}", không khớp --email "${email}". ` +
        'Dừng để tránh gắn quyền nhầm.',
    )
  }

  // 2) Custom Claim cho Rules isStaff()/hasRole().
  await auth.setCustomUserClaims(uid, { staff: true, role: 'owner' })
  const refreshed = await auth.getUser(uid)
  if (refreshed.customClaims?.staff !== true) {
    throw new Error('Đã gọi setCustomUserClaims nhưng claim staff chưa có hiệu lực.')
  }
  console.log(
    `[seed-staff] Claim OK: staff=${refreshed.customClaims.staff}, role=${refreshed.customClaims.role}`,
  )
  console.log(
    '[seed-staff] Lưu ý: user phải đăng xuất/đăng nhập lại (hoặc chờ token refresh) để claim mới vào ID token.',
  )

  // 3) staff_users/{uid} — idempotent, giữ createdAt cũ.
  const staffRef = db.doc(`staff_users/${uid}`)
  const staffSnap = await staffRef.get()
  await staffRef.set(
    {
      email: email.toLowerCase(),
      displayName: name.trim(),
      role: 'owner',
      active: true,
      createdAt: staffSnap.exists
        ? staffSnap.get('createdAt') ?? FieldValue.serverTimestamp()
        : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
  console.log(`[seed-staff] Đã ghi staff_users/${uid} (${email}).`)

  // 4) clinic_config/schedule — CHỈ seed khi chưa tồn tại.
  const scheduleRef = db.doc('clinic_config/schedule')
  const scheduleSnap = await scheduleRef.get()
  if (scheduleSnap.exists) {
    console.log(
      '[seed-staff] clinic_config/schedule đã tồn tại — KHÔNG ghi đè. ' +
        'Sửa giờ/cấu hình qua UI quản lý lịch.',
    )
  } else {
    await scheduleRef.set(clinicScheduleDocument())
    console.log(
      '[seed-staff] Đã seed clinic_config/schedule (T2–T6 18–21h, T7–CN 8–11h & 14–17h).',
    )
    console.log(`[seed-staff] clinicInfo: ${CLINIC_INFO.name} — ${CLINIC_INFO.phone}`)
    console.log(
      `[seed-staff] Người ký: ${CLINIC_INFO.doctorTitle}. ${CLINIC_INFO.doctorName}`,
    )
  }

  console.log('[seed-staff] Hoàn tất. XÓA service account key ngay sau khi dùng.')
}

main().catch((error) => {
  console.error(`[seed-staff] Lỗi: ${error.message}`)
  process.exitCode = 1
})
