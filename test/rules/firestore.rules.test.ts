import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'

const PROJECT_ID = 'demo-pk-mat'
const STAFF_UID = 'staff-doctor'
const ANON_UID = 'anon-booker'
const OTHER_UID = 'other-anon'

const DAY_MS = 24 * 60 * 60 * 1000

let testEnv: RulesTestEnvironment

function emulatorTarget() {
  const value = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
  const [host, port] = value.split(':')
  return { host: host || '127.0.0.1', port: Number(port) || 8080 }
}

function anonDb() {
  return testEnv.authenticatedContext(ANON_UID).firestore()
}

function staffDb() {
  return testEnv.authenticatedContext(STAFF_UID, { staff: true }).firestore()
}

// Single-operator: tài khoản seed có claim staff:true + role owner, được ghi đơn.
function doctorDb() {
  return testEnv
    .authenticatedContext('staff-owner', { staff: true, role: 'owner' })
    .firestore()
}

function doctorRoleDb() {
  return testEnv
    .authenticatedContext('staff-doctor-role', { staff: true, role: 'doctor' })
    .firestore()
}

function isoDate(offsetDays: number) {
  return new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10)
}

const CLINIC_OFFSET_MS = 7 * 60 * 60 * 1000

/** Ngày theo đồng hồ phòng khám (UTC+7), không phụ thuộc múi giờ máy chạy. */
function clinicIsoDate(offsetDays: number) {
  return new Date(Date.now() + CLINIC_OFFSET_MS + offsetDays * DAY_MS)
    .toISOString()
    .slice(0, 10)
}

/** 0 = Chủ nhật … 6 = Thứ Bảy (giống Date.getUTCDay). */
function weekdayOfIso(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

/** slotStartAt đúng UTC cho date + slot theo giờ VN. */
function slotStartTimestamp(date: string, slot: string): Timestamp {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = slot.split(':').map(Number)
  return Timestamp.fromDate(
    new Date(
      Date.UTC(year, month - 1, day, hour, minute) - CLINIC_OFFSET_MS,
    ),
  )
}

/** Ngày Thứ Hai..Thứ Sáu gần nhất (offset 1..7) — slot 18:00 luôn hợp lệ. */
function nextWeekdayDate(): string {
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = clinicIsoDate(offset)
    const weekday = weekdayOfIso(date)
    if (weekday >= 1 && weekday <= 5) return date
  }
  return clinicIsoDate(2)
}

/** Ngày đúng thứ cần tìm, với slot nằm trong cửa sổ now..now+7d. */
function dateForWeekdayWithinWindow(targetDow: number, slot: string): string {
  const now = Date.now()
  for (let offset = 0; offset <= 7; offset += 1) {
    const date = clinicIsoDate(offset)
    if (weekdayOfIso(date) !== targetDow) continue
    const start = slotStartTimestamp(date, slot).toMillis()
    if (start > now && start <= now + 7 * DAY_MS) return date
  }
  throw new Error(`Không tìm được ngày thứ ${targetDow} cho slot ${slot}`)
}

const slotDate = nextWeekdayDate()
const slotTime = '18:00'
// ID counter không có dấu hai chấm: YYYY-MM-DD_HHmm (plan-neon-gap §7(a)).
const slotId = `${slotDate}_${slotTime.replace(':', '')}`

function appointmentData(overrides: Record<string, unknown> = {}) {
  return {
    guestName: 'Nguyễn Văn A',
    guestPhone: '0912345678',
    guestDob: '1990-01-01',
    scheduledDate: slotDate,
    scheduledSlot: slotTime,
    slotStartAt: slotStartTimestamp(slotDate, slotTime),
    notes: '',
    status: 'booked',
    bookedByUid: ANON_UID,
    patientId: null,
    encounterId: null,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides,
  }
}

function counterData(
  count: number,
  lastApptId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    date: slotDate,
    slotTime,
    count,
    lastApptId,
    updatedAt: Timestamp.now(),
    ...overrides,
  }
}

function patientData(overrides: Record<string, unknown> = {}) {
  return {
    patientCode: 'CV-260601',
    legacyPatientId: null,
    fullName: 'Nguyễn Văn A',
    fullNameNormalized: 'nguyen van a',
    dob: '1990-01-01',
    gender: 'M',
    phone: '0912345678',
    secondaryPhone: null,
    nationalId: null,
    address: null,
    guardian: null,
    guardianRequired: false,
    allergies: '',
    medicalHistory: null,
    legacyChiefComplaint: null,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    createdBy: STAFF_UID,
    ...overrides,
  }
}

function encounterData(overrides: Record<string, unknown> = {}) {
  return {
    encounterCode: 'ENC-20261206-001',
    legacyEncounterId: null,
    patientId: 'patient-1',
    patientSnapshot: {
      fullName: 'Nguyễn Văn A',
      dob: '1990-01-01',
      phone: '0912345678',
      gender: 'M',
      patientCode: 'CV-260601',
    },
    appointmentId: null,
    visitDate: isoDate(0),
    queueOrder: 1,
    version: 1,
    status: 'in_progress',
    chiefComplaint: '',
    hpi: '',
    history: '',
    va: {
      ucOd: '10/10',
      ucOs: '10/10',
      ccOd: '10/10',
      ccOs: '10/10',
      phOd: '',
      phOs: '',
      bcOd: '',
      bcOs: '',
      bcVaSource: { od: 'finalRx', os: 'finalRx' },
    },
    iop: { od: 16, os: 16, method: 'Tonopen' },
    exam: {
      od: {
        eyelidLacrimal: '',
        conjunctiva: '',
        cornea: '',
        anteriorChamber: '',
        irisPupil: '',
        lens: '',
        vitreous: '',
        fundus: '',
        motilityOrbit: '',
      },
      os: {
        eyelidLacrimal: '',
        conjunctiva: '',
        cornea: '',
        anteriorChamber: '',
        irisPupil: '',
        lens: '',
        vitreous: '',
        fundus: '',
        motilityOrbit: '',
      },
      otherFindings: '',
    },
    diagnoses: [],
    treatmentPlan: '',
    internalDoctorNote: '',
    weightKg: null,
    patientAgeMonths: 420,
    followUpDate: null,
    hasRefraction: false,
    hasPrescription: false,
    createdBy: STAFF_UID,
    updatedBy: STAFF_UID,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    completedAt: null,
    ...overrides,
  }
}

function prescriptionData(overrides: Record<string, unknown> = {}) {
  return {
    encounterId: 'encounter-1',
    patientId: 'patient-1',
    visitDate: isoDate(0),
    doctorUid: STAFF_UID,
    doctorName: 'BS Ngô Hữu Thế',
    items: [
      {
        lineId: 'line-1',
        medicineId: 'med-1',
        name: 'Nước muối sinh lý',
        activeIngredient: 'NaCl 0.9%',
        eye: 'OU',
        dosage: '1 giọt',
        frequency: '4 lần/ngày',
        durationDays: 7,
        quantity: 1,
        unit: 'Lọ',
        instruction: '',
      },
    ],
    generalAdvice: '',
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    updatedBy: STAFF_UID,
    ...overrides,
  }
}

function refractionData(overrides: Record<string, unknown> = {}) {
  return {
    encounterId: 'encounter-rx',
    patientId: 'patient-1',
    visitDate: isoDate(0),
    version: 1,
    oldRx: {
      od: { sph: -1, cyl: -0.5, axis: 90 },
      os: { sph: -1, cyl: -0.5, axis: 90 },
      addOd: null,
      addOs: null,
      pd: 62,
    },
    objective: null,
    finalRx: {
      od: { sph: -1, cyl: -0.5, axis: 90 },
      os: { sph: -1, cyl: -0.5, axis: 90 },
      addOd: null,
      addOs: null,
      pdFar: 62,
      pdNear: null,
      vaOd: '10/10',
      vaOs: '10/10',
    },
    lensType: 'SV_Glasses',
    instructions: '',
    optometristUid: STAFF_UID,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    updatedBy: STAFF_UID,
    ...overrides,
  }
}

function tokenData(overrides: Record<string, unknown> = {}) {  return {
    patientId: 'patient-1',
    encounterId: 'encounter-1',
    expiresAt: Timestamp.fromMillis(Date.now() + 30 * DAY_MS),
    revoked: false,
    createdAt: Timestamp.now(),
    createdBy: STAFF_UID,
    payload: {
      patient: {
        patientCode: 'CV-260601',
        fullName: 'Nguyễn Văn A',
        dob: '1990-01-01',
        gender: 'M',
      },
      encounter: {
        encounterCode: 'ENC-20261206-001',
        visitDate: isoDate(0),
        chiefComplaint: '',
        diagnoses: [],
        finalRx: null,
        prescriptionItems: [],
        treatmentPlan: '',
      },
      history: [],
    },
    ...overrides,
  }
}

async function seedBookedAppointment(
  appointmentId: string,
  count: number,
  overrides: Record<string, unknown> = {},
) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(
      doc(db, 'appointments', appointmentId),
      appointmentData({ bookedByUid: ANON_UID, ...overrides }),
    )
    await setDoc(
      doc(db, 'slot_counters', slotId),
      counterData(count, appointmentId),
    )
  })
}

function cancelBatch(
  db: ReturnType<typeof anonDb>,
  appointmentId: string,
  counterCount: number,
  appointmentOverrides: Record<string, unknown> = {},
) {
  const batch = writeBatch(db)
  batch.update(doc(db, 'appointments', appointmentId), {
    status: 'cancelled',
    cancelledAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...appointmentOverrides,
  })
  batch.update(doc(db, 'slot_counters', slotId), {
    count: counterCount,
    cancelledApptId: appointmentId,
    updatedAt: Timestamp.now(),
  })
  return batch
}

beforeAll(async () => {
  const { host, port } = emulatorTarget()
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host,
      port,
    },
  })
})

afterAll(async () => {
  await testEnv.cleanup()
})

beforeEach(async () => {
  await testEnv.clearFirestore()
})

describe('patients', () => {
  it('chưa đăng nhập không đọc được patients (get và list)', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'patients', 'patient-1'), patientData())
    })

    const db = testEnv.unauthenticatedContext().firestore()
    await assertFails(getDoc(doc(db, 'patients', 'patient-1')))
    await assertFails(getDocs(collection(db, 'patients')))
  })

  it('staff (Custom Claim staff:true) đọc được patients', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'patients', 'patient-1'), patientData())
    })

    await assertSucceeds(getDoc(doc(staffDb(), 'patients', 'patient-1')))
  })

  it('staff không được xóa hồ sơ bệnh nhân', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'patients', 'patient-1'), patientData())
    })

    await assertFails(deleteDoc(doc(staffDb(), 'patients', 'patient-1')))
  })

  it('bắt buộc guardian khi guardianRequired = true', async () => {
    const db = staffDb()

    await assertFails(
      setDoc(
        doc(db, 'patients', 'child-no-guardian'),
        patientData({ dob: '2024-01-01', guardianRequired: true, guardian: null }),
      ),
    )

    await assertSucceeds(
      setDoc(
        doc(db, 'patients', 'child-with-guardian'),
        patientData({
          dob: '2024-01-01',
          guardianRequired: true,
          guardian: {
            name: 'Nguyễn Thị B',
            relation: 'Mẹ',
            phone: '0987654321',
          },
        }),
      ),
    )
  })
})

describe('appointments + slot_counters', () => {
  it('anonymous đặt đúng lịch mình tạo: +1 counter, đọc lại được', async () => {
    const appointmentId = 'appt-ok'
    const db = anonDb()
    const batch = writeBatch(db)
    batch.set(
      doc(db, 'appointments', appointmentId),
      appointmentData({ bookedByUid: ANON_UID }),
    )
    batch.set(
      doc(db, 'slot_counters', slotId),
      counterData(1, appointmentId),
    )

    await assertSucceeds(batch.commit())
    await assertSucceeds(getDoc(doc(anonDb(), 'appointments', appointmentId)))
    await assertSucceeds(
      getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'slot_counters', slotId)),
    )
  })

  it('anonymous không đọc được lịch của người khác', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'appointments', 'appt-other'),
        appointmentData({ bookedByUid: 'another-anon' }),
      )
    })

    await assertFails(getDoc(doc(anonDb(), 'appointments', 'appt-other')))
  })

  it('anonymous không list được appointments', async () => {
    await assertFails(getDocs(collection(anonDb(), 'appointments')))
  })

  it('đặt slot vượt 3 bị chặn', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'slot_counters', slotId),
        counterData(3, 'appt-old'),
      )
    })

    const appointmentId = 'appt-fourth'
    const db = anonDb()
    const batch = writeBatch(db)
    batch.set(
      doc(db, 'appointments', appointmentId),
      appointmentData({ bookedByUid: ANON_UID }),
    )
    batch.set(
      doc(db, 'slot_counters', slotId),
      counterData(4, appointmentId),
    )

    await assertFails(batch.commit())
  })

  it('counter ID còn dấu hai chấm bị chặn', async () => {
    const appointmentId = 'appt-colon-id'
    const db = anonDb()
    const batch = writeBatch(db)
    batch.set(
      doc(db, 'appointments', appointmentId),
      appointmentData({ bookedByUid: ANON_UID }),
    )
    // Sai định dạng: giữ nguyên dấu hai chấm trong giờ thay vì bỏ đi.
    batch.set(
      doc(db, 'slot_counters', `${slotDate}_${slotTime}`),
      counterData(1, appointmentId),
    )

    await assertFails(batch.commit())
  })

  it('đặt quá 7 ngày bị chặn', async () => {
    const appointmentId = 'appt-too-far'
    const db = anonDb()
    const batch = writeBatch(db)
    batch.set(
      doc(db, 'appointments', appointmentId),
      appointmentData({
        bookedByUid: ANON_UID,
        slotStartAt: Timestamp.fromMillis(Date.now() + 8 * DAY_MS),
      }),
    )
    batch.set(
      doc(db, 'slot_counters', slotId),
      counterData(1, appointmentId),
    )

    await assertFails(batch.commit())
  })
})

describe('khách tự hủy lịch', () => {
  it('hủy trước giờ hẹn: pass và counter giảm đúng 1', async () => {
    const appointmentId = 'appt-cancel-ok'
    await seedBookedAppointment(appointmentId, 2)

    await assertSucceeds(cancelBatch(anonDb(), appointmentId, 1).commit())

    const counter = await getDoc(
      doc(
        testEnv.unauthenticatedContext().firestore(),
        'slot_counters',
        slotId,
      ),
    )
    expect(counter.data()?.count).toBe(1)
  })

  it('hủy sau giờ hẹn bị chặn', async () => {
    const appointmentId = 'appt-cancel-late'
    await seedBookedAppointment(appointmentId, 1, {
      slotStartAt: Timestamp.fromMillis(Date.now() - 60 * 60 * 1000),
    })

    await assertFails(cancelBatch(anonDb(), appointmentId, 0).commit())
  })

  it('khách khác (uid khác) không hủy hộ được', async () => {
    const appointmentId = 'appt-cancel-other'
    await seedBookedAppointment(appointmentId, 1)

    const db = testEnv.authenticatedContext(OTHER_UID).firestore()
    const batch = writeBatch(db)
    batch.update(doc(db, 'appointments', appointmentId), {
      status: 'cancelled',
      cancelledAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    })
    batch.update(doc(db, 'slot_counters', slotId), {
      count: 0,
      cancelledApptId: appointmentId,
      updatedAt: Timestamp.now(),
    })

    await assertFails(batch.commit())
  })

  it('staff hủy được mọi lúc, kể cả sau giờ hẹn', async () => {
    const appointmentId = 'appt-staff-cancel'
    await seedBookedAppointment(appointmentId, 1, {
      slotStartAt: Timestamp.fromMillis(Date.now() - DAY_MS),
    })

    const db = staffDb()
    const batch = writeBatch(db)
    batch.update(doc(db, 'appointments', appointmentId), {
      status: 'cancelled',
      cancelledAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    })

    await assertSucceeds(batch.commit())
  })

  it('staff cập nhật counter mọi lúc, không cần lịch hủy', async () => {
    const appointmentId = 'appt-staff-counter'
    await seedBookedAppointment(appointmentId, 2)

    await assertSucceeds(
      setDoc(
        doc(staffDb(), 'slot_counters', slotId),
        {
          count: 1,
          lastApptId: appointmentId,
          updatedAt: Timestamp.now(),
        },
        { merge: true },
      ),
    )
  })

  it('hủy lượt đã cancelled bị chặn', async () => {
    const appointmentId = 'appt-already-cancelled'
    await seedBookedAppointment(appointmentId, 1, { status: 'cancelled' })

    await assertFails(cancelBatch(anonDb(), appointmentId, 0).commit())
  })

  it('hủy kèm sửa guestName hoặc slotStartAt bị chặn', async () => {
    const appointmentId = 'appt-cancel-tamper'
    await seedBookedAppointment(appointmentId, 1)

    await assertFails(
      cancelBatch(anonDb(), appointmentId, 0, {
        guestName: 'Tên Khác',
      }).commit(),
    )
    await assertFails(
      cancelBatch(anonDb(), appointmentId, 0, {
        slotStartAt: Timestamp.fromMillis(Date.now() + 3 * DAY_MS),
      }).commit(),
    )
  })

  it('giảm counter không kèm hủy lịch bị chặn', async () => {
    const appointmentId = 'appt-no-cancel'
    await seedBookedAppointment(appointmentId, 2)

    await assertFails(
      setDoc(
        doc(anonDb(), 'slot_counters', slotId),
        {
          count: 1,
          cancelledApptId: appointmentId,
          updatedAt: Timestamp.now(),
        },
        { merge: true },
      ),
    )
  })

  it('giảm counter xuống âm bị chặn', async () => {
    const appointmentId = 'appt-negative-counter'
    await seedBookedAppointment(appointmentId, 0)

    await assertFails(cancelBatch(anonDb(), appointmentId, -1).commit())
  })

  it('giảm counter quá 1 bị chặn', async () => {
    const appointmentId = 'appt-drop-two'
    await seedBookedAppointment(appointmentId, 3)

    await assertFails(cancelBatch(anonDb(), appointmentId, 1).commit())
  })
})

describe('share_tokens', () => {
  it('anonymous không list được share_tokens', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'share_tokens', 'a'.repeat(43)),
        tokenData(),
      )
    })

    await assertFails(getDocs(collection(anonDb(), 'share_tokens')))
  })

  it('token còn hiệu lực get được', async () => {
    const token = 'b'.repeat(43)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'share_tokens', token), tokenData())
    })

    await assertSucceeds(
      getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'share_tokens', token)),
    )
  })

  it('token hết hạn bị chặn', async () => {
    const token = 'c'.repeat(43)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'share_tokens', token),
        tokenData({
          expiresAt: Timestamp.fromMillis(Date.now() - DAY_MS),
        }),
      )
    })

    await assertFails(
      getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'share_tokens', token)),
    )
  })

  it('token bị thu hồi bị chặn', async () => {
    const token = 'd'.repeat(43)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'share_tokens', token),
        tokenData({ revoked: true }),
      )
    })

    await assertFails(
      getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'share_tokens', token)),
    )
  })
})

describe('clinical records', () => {
  it('VA phải là string', async () => {
    const db = staffDb()

    await assertFails(
      setDoc(
        doc(db, 'encounters', 'encounter-bad-va'),
        encounterData({
          va: {
            ucOd: 10,
            ucOs: '10/10',
            ccOd: '10/10',
            ccOs: '10/10',
            phOd: '',
            phOs: '',
          },
        }),
      ),
    )

    await assertSucceeds(
      setDoc(doc(db, 'encounters', 'encounter-good-va'), encounterData()),
    )
  })

  it('lensType theo đúng 8 giá trị chuẩn', async () => {
    const db = staffDb()
    const rx = {
      encounterId: 'enc-rx',
      patientId: 'patient-1',
      visitDate: isoDate(0),
      oldRx: {
        od: { sph: 0, cyl: 0, axis: null },
        os: { sph: 0, cyl: 0, axis: null },
        addOd: null,
        addOs: null,
        pd: null,
      },
      objective: null,
      finalRx: {
        od: { sph: -1, cyl: 0, axis: null },
        os: { sph: -1, cyl: 0, axis: null },
        addOd: null,
        addOs: null,
        pdFar: 62,
        pdNear: null,
        vaOd: '10/10',
        vaOs: '10/10',
      },
      instructions: '',
      optometristUid: STAFF_UID,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      updatedBy: STAFF_UID,
    }

    const lensTypes = [
      'SV_Glasses',
      'Bifocal',
      'Progressive',
      'Myopia_Control',
      'SV_Contact',
      'Progressive_Contact',
      'Ortho_K',
      'Other',
    ]
    for (const lensType of lensTypes) {
      await assertSucceeds(
        setDoc(doc(db, 'refractions', 'enc-rx'), { ...rx, lensType }),
      )
    }

    await assertFails(
      setDoc(doc(db, 'refractions', 'enc-rx'), {
        ...rx,
        lensType: 'Not_A_Lens',
      }),
    )
  })

  it('chưa đăng nhập không list được encounters', async () => {
    await assertFails(
      getDocs(
        collection(testEnv.unauthenticatedContext().firestore(), 'encounters'),
      ),
    )
  })
})

describe('đặt lịch: ngày nghỉ, hết chỗ, quá giờ, counter', () => {
  function overrideData(overrides: Record<string, unknown> = {}) {
    return {
      isClosed: false,
      closedSlots: [],
      customSlots: null,
      maxPatientsPerSlot: null,
      reason: null,
      updatedAt: Timestamp.now(),
      updatedBy: STAFF_UID,
      ...overrides,
    }
  }

  function bookingBatch(
    appointmentId: string,
    counterValue: number,
    overrides: Record<string, unknown> = {},
  ) {
    const db = anonDb()
    const batch = writeBatch(db)
    batch.set(
      doc(db, 'appointments', appointmentId),
      appointmentData({ bookedByUid: ANON_UID, ...overrides }),
    )
    batch.set(
      doc(db, 'slot_counters', slotId),
      counterData(counterValue, appointmentId),
    )
    return batch
  }

  async function seedOverride(overrides: Record<string, unknown> = {}) {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'schedule_overrides', slotDate),
        overrideData(overrides),
      )
    })
  }

  it('đặt vào ngày isClosed = true bị chặn', async () => {
    await seedOverride({ isClosed: true, reason: 'Phòng khám nghỉ lễ' })

    await assertFails(bookingBatch('appt-closed-day', 1).commit())
  })

  it('đặt slot nằm trong closedSlots bị chặn', async () => {
    await seedOverride({ closedSlots: [slotTime] })

    await assertFails(bookingBatch('appt-closed-slot', 1).commit())
  })

  it('đặt slot thứ 4 khi counter đã đủ 3 bị chặn', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'slot_counters', slotId),
        counterData(3, 'appt-old-1'),
      )
    })

    await assertFails(bookingBatch('appt-fourth-new', 4).commit())
  })

  it('đặt slot đã qua giờ bị chặn', async () => {
    await assertFails(
      bookingBatch('appt-past-slot', 1, {
        slotStartAt: Timestamp.fromMillis(Date.now() - 60 * 60 * 1000),
      }).commit(),
    )
  })

  it('anonymous không list được appointments dù đã có lịch', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'appointments', 'appt-listed'),
        appointmentData({ bookedByUid: ANON_UID }),
      )
    })

    await assertFails(getDocs(collection(anonDb(), 'appointments')))
  })

  it('đặt hợp lệ: pass, counter tăng đúng 1 và đọc lại được', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'slot_counters', slotId),
        counterData(1, 'appt-existing'),
      )
    })

    await assertSucceeds(bookingBatch('appt-second', 2).commit())

    const counter = await getDoc(
      doc(
        testEnv.unauthenticatedContext().firestore(),
        'slot_counters',
        slotId,
      ),
    )
    expect(counter.data()?.count).toBe(2)
    await assertSucceeds(
      getDoc(doc(anonDb(), 'appointments', 'appt-second')),
    )
  })
})

describe('clinic-001: tiếp nhận + khám lâm sàng + đơn thuốc', () => {
  it('anonymous không đọc được patients/encounters (get + list)', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      await setDoc(doc(db, 'patients', 'patient-1'), patientData())
      await setDoc(doc(db, 'encounters', 'encounter-1'), encounterData())
    })

    const db = testEnv.unauthenticatedContext().firestore()
    await assertFails(getDoc(doc(db, 'patients', 'patient-1')))
    await assertFails(getDocs(collection(db, 'patients')))
    await assertFails(getDoc(doc(db, 'encounters', 'encounter-1')))
    await assertFails(getDocs(collection(db, 'encounters')))
  })

  it('staff tạo patient thiếu guardian khi trẻ < 72 tháng bị chặn', async () => {
    await assertFails(
      setDoc(
        doc(staffDb(), 'patients', 'child-under-72m'),
        patientData({
          dob: '2024-06-01',
          guardianRequired: true,
          guardian: null,
        }),
      ),
    )

    await assertSucceeds(
      setDoc(
        doc(staffDb(), 'patients', 'child-with-guardian'),
        patientData({
          dob: '2024-06-01',
          guardianRequired: true,
          guardian: {
            name: 'Nguyễn Thị B',
            relation: 'Mẹ',
            phone: '0987654321',
          },
        }),
      ),
    )
  })

  it('staff tạo encounter in_progress được phép', async () => {
    await assertSucceeds(
      setDoc(
        doc(staffDb(), 'encounters', 'encounter-new'),
        encounterData({ status: 'in_progress' }),
      ),
    )
  })

  it('diagnoses có source/icdVersion vẫn qua Rules (chỉ kiểm tra list)', async () => {
    await assertSucceeds(
      setDoc(
        doc(staffDb(), 'encounters', 'encounter-icd10'),
        encounterData({
          status: 'in_progress',
          diagnoses: [
            {
              code: 'H10.0',
              name: 'Viêm kết mạc nhầy mủ',
              eye: 'OU',
              source: 'icd10',
              icdVersion: 'TT06-2026',
            },
          ],
        }),
      ),
    )
  })

  it('VA kiểu số bị chặn', async () => {
    await assertFails(
      setDoc(
        doc(staffDb(), 'encounters', 'encounter-va-number'),
        encounterData({
          va: {
            ucOd: 10,
            ucOs: '10/10',
            ccOd: '10/10',
            ccOs: '10/10',
            phOd: '',
            phOs: '',
          },
        }),
      ),
    )
  })

  it('staff không được sửa đơn thuốc; chỉ bác sĩ được ghi', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      await setDoc(
        doc(db, 'encounters', 'encounter-1'),
        encounterData({ patientAgeMonths: 420, weightKg: null }),
      )
      await setDoc(
        doc(db, 'prescriptions', 'encounter-1'),
        prescriptionData(),
      )
    })

    await assertFails(
      updateDoc(doc(staffDb(), 'prescriptions', 'encounter-1'), {
        items: [],
        updatedAt: Timestamp.now(),
      }),
    )

    await assertSucceeds(
      updateDoc(doc(doctorDb(), 'prescriptions', 'encounter-1'), {
        items: [],
        updatedAt: Timestamp.now(),
      }),
    )
  })

  it('staff không được xóa encounter', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'encounters', 'encounter-1'),
        encounterData(),
      )
    })

    await assertFails(
      deleteDoc(doc(staffDb(), 'encounters', 'encounter-1')),
    )
  })
})

describe('refraction-001: khúc xạ + share token QR', () => {
  it('anonymous get share token còn hạn = pass', async () => {
    const token = 'e'.repeat(43)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'share_tokens', token), tokenData())
    })

    await assertSucceeds(
      getDoc(
        doc(
          testEnv.unauthenticatedContext().firestore(),
          'share_tokens',
          token,
        ),
      ),
    )
  })

  it('anonymous get share token hết hạn = deny', async () => {
    const token = 'f'.repeat(43)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'share_tokens', token),
        tokenData({
          expiresAt: Timestamp.fromMillis(Date.now() - 1000),
        }),
      )
    })

    await assertFails(
      getDoc(
        doc(
          testEnv.unauthenticatedContext().firestore(),
          'share_tokens',
          token,
        ),
      ),
    )
  })

  it('anonymous get share token đã thu hồi = deny', async () => {
    const token = 'g'.repeat(43)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'share_tokens', token),
        tokenData({ revoked: true }),
      )
    })

    await assertFails(
      getDoc(
        doc(
          testEnv.unauthenticatedContext().firestore(),
          'share_tokens',
          token,
        ),
      ),
    )
  })

  it('anonymous list share_tokens = deny', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'share_tokens', 'h'.repeat(43)),
        tokenData(),
      )
    })

    await assertFails(getDocs(collection(anonDb(), 'share_tokens')))
  })

  it('staff tạo token 30/90 ngày = pass', async () => {
    const token = 'i'.repeat(43)
    await assertSucceeds(
      setDoc(
        doc(staffDb(), 'share_tokens', token),
        tokenData({
          expiresAt: Timestamp.fromMillis(Date.now() + 90 * DAY_MS),
        }),
      ),
    )
  })

  it('staff thu hồi token = pass', async () => {
    const token = 'j'.repeat(43)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'share_tokens', token), tokenData())
    })

    await assertSucceeds(
      updateDoc(doc(staffDb(), 'share_tokens', token), { revoked: true }),
    )
  })

  it('refraction lensType ngoài enum = deny', async () => {
    await assertFails(
      setDoc(
        doc(staffDb(), 'refractions', 'encounter-rx'),
        refractionData({ lensType: 'Not_A_Lens' }),
      ),
    )
  })

  it('refraction axis 181 = deny', async () => {
    const data = refractionData()
    const bad = {
      ...data,
      finalRx: {
        ...(data.finalRx as Record<string, unknown>),
        od: { sph: -1, cyl: -0.5, axis: 181 },
      },
    }

    await assertFails(
      setDoc(doc(staffDb(), 'refractions', 'encounter-rx'), bad),
    )
  })

  it('staff xóa refraction = deny', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'refractions', 'encounter-rx'),
        refractionData(),
      )
    })

    await assertFails(
      deleteDoc(doc(staffDb(), 'refractions', 'encounter-rx')),
    )
  })

  it('old Rx có prism + VA + note hợp lệ = pass', async () => {
    const data = refractionData()
    const withExtras = {
      ...data,
      oldRx: {
        ...(data.oldRx as Record<string, unknown>),
        prism: {
          od: { power: 2, base: 'BO' },
          os: null,
        },
        vaOd: '10/10',
        vaOs: '9/10',
        note: 'Kính cũ đeo 2 năm',
      },
    }

    await assertSucceeds(
      setDoc(doc(staffDb(), 'refractions', 'encounter-rx'), withExtras),
    )
  })

  it('old Rx VA quá 30 ký tự = deny', async () => {
    const data = refractionData()
    const bad = {
      ...data,
      oldRx: {
        ...(data.oldRx as Record<string, unknown>),
        vaOd: 'a'.repeat(31),
      },
    }

    await assertFails(
      setDoc(doc(staffDb(), 'refractions', 'encounter-rx'), bad),
    )
  })
})

describe('share_tokens — trần 90 ngày (Neon reconcile §6.3)', () => {
  it('staff tạo token quá 90 ngày = deny', async () => {
    await assertFails(
      setDoc(
        doc(staffDb(), 'share_tokens', 'l'.repeat(43)),
        tokenData({
          expiresAt: Timestamp.fromMillis(Date.now() + 91 * DAY_MS),
        }),
      ),
    )
  })

  it('staff gia hạn quá 90 ngày = deny, đúng 90 ngày = pass', async () => {
    const token = 'm'.repeat(43)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'share_tokens', token), tokenData())
    })

    await assertFails(
      updateDoc(doc(staffDb(), 'share_tokens', token), {
        expiresAt: Timestamp.fromMillis(Date.now() + 91 * DAY_MS),
      }),
    )

    await assertSucceeds(
      updateDoc(doc(staffDb(), 'share_tokens', token), {
        expiresAt: Timestamp.fromMillis(Date.now() + 90 * DAY_MS),
      }),
    )
  })
})

describe('clinic-fix-001: VA mở rộng, BCVA, ghi chú nội bộ, đơn thuốc', () => {
  function vaWith(overrides: Record<string, unknown> = {}) {
    return {
      ucOd: '10/10',
      ucOs: '10/10',
      ccOd: '',
      ccOs: '',
      phOd: '',
      phOs: '',
      bcOd: '12/10',
      bcOs: '',
      bcVaSource: { od: 'manual', os: 'finalRx' },
      ...overrides,
    }
  }

  it('VA tự do 30 ký tự pass; ngày/quá dài bị chặn', async () => {
    await assertSucceeds(
      setDoc(
        doc(staffDb(), 'encounters', 'enc-va-free'),
        encounterData({ va: vaWith({ ucOd: 'a'.repeat(30) }) }),
      ),
    )

    for (const bad of [
      '2026-12-06',
      '06/12/2026',
      '10/10/10',
      'Oct 10 2026',
      'a'.repeat(31),
    ]) {
      await assertFails(
        setDoc(
          doc(staffDb(), 'encounters', 'enc-va-bad'),
          encounterData({ va: vaWith({ ucOd: bad }) }),
        ),
      )
    }
  })

  it('share payload chứa PII/ghi chú nội bộ = deny', async () => {
    const token = 'k'.repeat(43)
    const base = tokenData()

    await assertFails(
      setDoc(
        doc(staffDb(), 'share_tokens', token),
        {
          ...base,
          payload: {
            ...base.payload,
            patient: { ...base.payload.patient, phone: '0912345678' },
          },
        },
      ),
    )
    await assertFails(
      setDoc(
        doc(staffDb(), 'share_tokens', token),
        {
          ...base,
          payload: {
            ...base.payload,
            encounter: {
              ...base.payload.encounter,
              internalDoctorNote: 'ghi chú riêng',
            },
          },
        },
      ),
    )
    await assertSucceeds(
      setDoc(doc(staffDb(), 'share_tokens', token), base),
    )
  })

  it('2 item cùng medicineId khác lineId/eye/dosage = pass', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'encounters', 'encounter-1'),
        encounterData({ patientAgeMonths: 420, weightKg: null }),
      )
    })

    const base = prescriptionData()
    const first = base.items[0] as Record<string, unknown>
    await assertSucceeds(
      setDoc(
        doc(doctorDb(), 'prescriptions', 'encounter-1'),
        {
          ...base,
          items: [
            first,
            { ...first, lineId: 'line-2', eye: 'OS', dosage: '2 giọt' },
          ],
        },
      ),
    )
  })

  it('trẻ < 72 tháng thiếu weightKg = deny; đủ weightKg = pass', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      await setDoc(
        doc(db, 'encounters', 'enc-child-no-weight'),
        encounterData({ patientAgeMonths: 24, weightKg: null }),
      )
      await setDoc(
        doc(db, 'encounters', 'enc-child-weight'),
        encounterData({ patientAgeMonths: 24, weightKg: 12.5 }),
      )
    })

    await assertFails(
      setDoc(
        doc(doctorDb(), 'prescriptions', 'enc-child-no-weight'),
        prescriptionData({ encounterId: 'enc-child-no-weight' }),
      ),
    )
    await assertSucceeds(
      setDoc(
        doc(doctorDb(), 'prescriptions', 'enc-child-weight'),
        prescriptionData({ encounterId: 'enc-child-weight' }),
      ),
    )
  })
})

describe('lookup-001: share_tokens bổ sung cho Cổng tra cứu', () => {
  it('anonymous tạo shareToken = deny', async () => {
    await assertFails(
      setDoc(
        doc(
          testEnv.unauthenticatedContext().firestore(),
          'share_tokens',
          'n'.repeat(43),
        ),
        tokenData(),
      ),
    )
  })

  it('staff list / query share_tokens đang hoạt động = pass', async () => {
    const token = 'o'.repeat(43)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'share_tokens', token),
        tokenData({ encounterId: 'encounter-list' }),
      )
    })

    await assertSucceeds(getDocs(collection(staffDb(), 'share_tokens')))
    await assertSucceeds(
      getDocs(
        query(
          collection(staffDb(), 'share_tokens'),
          where('encounterId', '==', 'encounter-list'),
          where('revoked', '==', false),
        ),
      ),
    )
  })

  it('payload chứa address/nationalId/guardian = deny', async () => {
    const base = tokenData()
    for (const patient of [
      { ...base.payload.patient, address: '123 Lê Lợi' },
      { ...base.payload.patient, nationalId: '012345678901' },
      { ...base.payload.patient, secondaryPhone: '0987654321' },
      {
        ...base.payload.patient,
        guardian: { name: 'Mẹ', relation: 'Mẹ', phone: '0987654321' },
      },
    ]) {
      await assertFails(
        setDoc(doc(staffDb(), 'share_tokens', 'p'.repeat(43)), {
          ...base,
          payload: { ...base.payload, patient },
        }),
      )
    }
  })

  it('payload chứa dataQualityFlags/legacyRawVa = deny', async () => {
    const base = tokenData()
    await assertFails(
      setDoc(doc(staffDb(), 'share_tokens', 's'.repeat(43)), {
        ...base,
        payload: {
          ...base.payload,
          dataQualityFlags: ['va_inferred_from_date'],
        },
      }),
    )
    await assertFails(
      setDoc(doc(staffDb(), 'share_tokens', 't'.repeat(43)), {
        ...base,
        payload: {
          ...base.payload,
          encounter: {
            ...base.payload.encounter,
            legacyRawVa: { ucOd: '2026-10-10T00:00:00.000Z' },
          },
        },
      }),
    )
    await assertSucceeds(
      setDoc(doc(staffDb(), 'share_tokens', 'u'.repeat(43)), base),
    )
  })

  it('payload internalDoctorNote ở cấp ngoài hoặc trong encounter = deny', async () => {
    const base = tokenData()
    await assertFails(
      setDoc(doc(staffDb(), 'share_tokens', 'q'.repeat(43)), {
        ...base,
        payload: { ...base.payload, internalDoctorNote: 'ghi chú nội bộ' },
      }),
    )
    await assertFails(
      setDoc(doc(staffDb(), 'share_tokens', 'r'.repeat(43)), {
        ...base,
        payload: {
          ...base.payload,
          encounter: {
            ...base.payload.encounter,
            internalDoctorNote: 'ghi chú nội bộ',
          },
        },
      }),
    )
  })
})

describe('booking-fix-001: Rules siết slotTime theo lịch mở cửa', () => {
  function bookingBatchFor(
    appointmentId: string,
    date: string,
    slot: string,
    counterValue: number,
    overrides: Record<string, unknown> = {},
  ) {
    const db = anonDb()
    const batch = writeBatch(db)
    batch.set(
      doc(db, 'appointments', appointmentId),
      appointmentData({
        bookedByUid: ANON_UID,
        scheduledDate: date,
        scheduledSlot: slot,
        slotStartAt: slotStartTimestamp(date, slot),
        ...overrides,
      }),
    )
    batch.set(
      doc(db, 'slot_counters', `${date}_${slot.replace(':', '')}`),
      counterData(counterValue, appointmentId, { date, slotTime: slot }),
    )
    return batch
  }

  it('slot 02:00 (ngoài giờ) hoặc 18:15 (sai bước 30 phút) bị chặn', async () => {
    await assertFails(
      bookingBatchFor('appt-off-hours', slotDate, '02:00', 1).commit(),
    )
    await assertFails(
      bookingBatchFor('appt-off-step', slotDate, '18:15', 1).commit(),
    )
  })

  it('08:00 ngày Thứ Hai bị chặn', async () => {
    const monday = dateForWeekdayWithinWindow(1, '08:00')
    await assertFails(
      bookingBatchFor('appt-monday-morning', monday, '08:00', 1).commit(),
    )
  })

  it('18:00 ngày Chủ nhật bị chặn', async () => {
    const sunday = dateForWeekdayWithinWindow(0, '18:00')
    await assertFails(
      bookingBatchFor('appt-sunday-evening', sunday, '18:00', 1).commit(),
    )
  })

  it('giả mạo slotStartAt Chủ nhật nhưng scheduledDate Thứ Hai bị chặn', async () => {
    const monday = dateForWeekdayWithinWindow(1, '18:00')
    const sunday = dateForWeekdayWithinWindow(0, '18:00')
    await assertFails(
      bookingBatchFor('appt-forged-start', monday, '18:00', 1, {
        slotStartAt: slotStartTimestamp(sunday, '18:00'),
      }).commit(),
    )

    const mondayMorning = dateForWeekdayWithinWindow(1, '08:00')
    const sundayMorning = dateForWeekdayWithinWindow(0, '08:00')
    await assertFails(
      bookingBatchFor('appt-forged-start-morning', mondayMorning, '08:00', 1, {
        slotStartAt: slotStartTimestamp(sundayMorning, '08:00'),
      }).commit(),
    )
  })

  it('đặt hợp lệ T2 18:00, T7 08:30 và slot trong customSlotTimes', async () => {
    const monday = dateForWeekdayWithinWindow(1, '18:00')
    const saturday = dateForWeekdayWithinWindow(6, '08:30')

    await assertSucceeds(
      bookingBatchFor('appt-mon-1800', monday, '18:00', 1).commit(),
    )
    await assertSucceeds(
      bookingBatchFor('appt-sat-0830', saturday, '08:30', 1).commit(),
    )

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'schedule_overrides', slotDate),
        {
          isClosed: false,
          closedSlots: [],
          customSlots: null,
          customSlotTimes: ['12:00'],
          maxPatientsPerSlot: null,
          reason: 'slot đặc biệt cuối tuần',
          updatedAt: Timestamp.now(),
          updatedBy: STAFF_UID,
        },
      )
    })
    await assertSucceeds(
      bookingBatchFor('appt-custom-slot', slotDate, '12:00', 1).commit(),
    )
  })
})

function medicineData(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Ofloxacin 0.3%',
    nameNormalized: 'ofloxacin 0.3%',
    activeIngredient: 'Ofloxacin',
    unit: 'Lọ 5ml',
    defaultDosage: '1 giọt',
    defaultFrequency: '4 lần/ngày',
    defaultInstruction: 'Nhỏ mắt',
    defaultEye: 'OD',
    defaultDurationDays: 7,
    defaultQuantity: 5,
    needsReview: false,
    legacyRawUsage: '',
    legacyMedicineId: 'MED-001',
    searchKeywords: ['kháng sinh', 'OFX'],
    active: true,
    updatedAt: Timestamp.now(),
    updatedBy: 'staff-owner',
    ...overrides,
  }
}

describe('medicine-catalog-001: quyền + miền giá trị danh mục thuốc', () => {
  it('owner/doctor tạo và sửa thuốc được phép', async () => {
    await assertSucceeds(
      setDoc(doc(doctorDb(), 'medicines', 'med-owner'), medicineData()),
    )
    await assertSucceeds(
      setDoc(doc(doctorRoleDb(), 'medicines', 'med-doctor'), medicineData()),
    )
    await assertSucceeds(
      updateDoc(doc(doctorDb(), 'medicines', 'med-owner'), {
        defaultQuantity: null,
        defaultDurationDays: null,
        needsReview: true,
      }),
    )
  })

  it('staff thuần (không role owner/doctor) bị từ chối create + update', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'medicines', 'med-existing'),
        medicineData(),
      )
    })
    await assertFails(
      setDoc(doc(staffDb(), 'medicines', 'med-staff'), medicineData()),
    )
    await assertFails(
      updateDoc(doc(staffDb(), 'medicines', 'med-existing'), {
        defaultDosage: '2 giọt',
      }),
    )
    await assertSucceeds(
      getDoc(doc(staffDb(), 'medicines', 'med-existing')),
    )
  })

  it('delete luôn bị từ chối (kể cả owner)', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'medicines', 'med-delete'),
        medicineData(),
      )
    })
    await assertFails(deleteDoc(doc(doctorDb(), 'medicines', 'med-delete')))
  })

  it('miền giá trị sai bị từ chối', async () => {
    const badCases: Array<Record<string, unknown>> = [
      { defaultDurationDays: 0 },
      { defaultDurationDays: 366 },
      { defaultDurationDays: 1.5 },
      { defaultQuantity: 0 },
      { defaultQuantity: 1000 },
      { defaultEye: 'XX' },
      { needsReview: 'yes' },
      { searchKeywords: Array.from({ length: 21 }, (_, index) => `k${index}`) },
      { searchKeywords: 'khong-phai-list' },
    ]
    for (const [index, bad] of badCases.entries()) {
      await assertFails(
        setDoc(
          doc(doctorDb(), 'medicines', `med-bad-${index}`),
          medicineData(bad),
        ),
      )
    }
  })
})

describe('refraction-fix-005: doc migrate khúc xạ', () => {
  const eye = { sph: -1, cyl: -0.5, axis: 90 }
  const oldRx = { od: eye, os: eye, addOd: null, addOs: null, pd: 62 }
  const finalRx = {
    od: eye,
    os: eye,
    addOd: null,
    addOs: null,
    pdFar: 62,
    pdNear: null,
    vaOd: '10/10',
    vaOs: '10/10',
  }

  /** Doc migrate do script ghi thẳng, không qua Rules: id rx_N, lensType null. */
  function migratedRx(
    recordType: 'old' | 'objective' | 'final',
    overrides: Record<string, unknown> = {},
  ) {
    return {
      encounterId: 'enc-mig',
      patientId: 'patient-1',
      visitDate: isoDate(0),
      recordType,
      lensType: null,
      oldRx,
      objective: recordType === 'objective' ? { od: eye, os: eye } : null,
      finalRx: recordType === 'final' ? finalRx : null,
      instructions: '',
      optometristUid: 'migration',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      updatedBy: 'migration',
      ...overrides,
    }
  }

  it('staff get/list/query được nhiều doc migrate lensType null', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      await setDoc(doc(db, 'refractions', 'rx_1'), migratedRx('old'))
      await setDoc(doc(db, 'refractions', 'rx_2'), migratedRx('objective'))
      await setDoc(doc(db, 'refractions', 'rx_3'), migratedRx('final'))
    })

    const db = staffDb()
    await assertSucceeds(getDoc(doc(db, 'refractions', 'rx_1')))
    await assertSucceeds(getDocs(collection(db, 'refractions')))
    await assertSucceeds(
      getDocs(
        query(
          collection(db, 'refractions'),
          where('encounterId', '==', 'enc-mig'),
        ),
      ),
    )
  })

  it('staff update trực tiếp doc migrate = deny (encounterId != docId)', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'refractions', 'rx_1'),
        migratedRx('old'),
      )
    })

    await assertFails(
      updateDoc(doc(staffDb(), 'refractions', 'rx_1'), {
        instructions: 'sửa tay trên doc migrate',
        updatedAt: Timestamp.now(),
      }),
    )
  })

  it('staff ghi doc chuẩn lensType SV_Glasses = pass', async () => {
    await assertSucceeds(
      setDoc(
        doc(staffDb(), 'refractions', 'enc-mig'),
        refractionData({ encounterId: 'enc-mig', lensType: 'SV_Glasses' }),
      ),
    )
  })

  it('lensType null + finalRx có độ kính = deny (Q1=1A)', async () => {
    await assertFails(
      setDoc(
        doc(staffDb(), 'refractions', 'enc-mig'),
        refractionData({
          encounterId: 'enc-mig',
          lensType: null,
          recordType: 'final',
        }),
      ),
    )
  })
})

describe('audit-plan-sync: siết Rules & sửa regex LogMAR', () => {
  it('VA "LogMAR 0.1" pass; ngày DD-MM-YYYY, DD.MM.YYYY và tháng tiếng Anh bị chặn', async () => {
    const base = encounterData()
    await assertSucceeds(
      setDoc(
        doc(staffDb(), 'encounters', 'enc-logmar'),
        encounterData({ va: { ...base.va, bcOd: 'LogMAR 0.1', bcOs: '12/10' } }),
      ),
    )
    for (const bad of ['06-12-2026', '06.12.2026', 'Oct 10 2026', '10 Mar 2026']) {
      await assertFails(
        setDoc(
          doc(staffDb(), 'encounters', `enc-bad-va-${bad.replace(/\W+/g, '')}`),
          encounterData({ va: { ...base.va, bcOd: bad } }),
        ),
      )
    }
  })

  it('encounter đã cancelled không được update hoặc mở lại', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'encounters', 'enc-cancelled'),
        encounterData({ status: 'cancelled' }),
      )
    })
    await assertFails(
      updateDoc(doc(staffDb(), 'encounters', 'enc-cancelled'), {
        status: 'in_progress',
        updatedAt: Timestamp.now(),
      }),
    )
  })

  it('đơn thuốc > 30 dòng bị từ chối', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'encounters', 'enc-rx31'),
        encounterData({ patientAgeMonths: 240 }),
      )
    })
    const sample = prescriptionData().items[0]
    const items = Array.from({ length: 31 }, (_, i) => ({
      ...sample,
      lineId: `line-${i}`,
    }))
    await assertFails(
      setDoc(
        doc(doctorDb(), 'prescriptions', 'enc-rx31'),
        prescriptionData({ encounterId: 'enc-rx31', items }),
      ),
    )
  })

  it('share_tokens cấm bỏ thu hồi, cấm gia hạn token đã hết hạn, cấm email/medicalHistory', async () => {
    const revokedToken = 'r'.repeat(43)
    const expiredToken = 'e'.repeat(43)
    const piiToken = 'p'.repeat(43)
    const future = Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000)
    const past = Timestamp.fromMillis(Date.now() - 60 * 60 * 1000)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      await setDoc(
        doc(db, 'share_tokens', revokedToken),
        tokenData({ revoked: true, expiresAt: future }),
      )
      await setDoc(
        doc(db, 'share_tokens', expiredToken),
        tokenData({ revoked: false, expiresAt: past }),
      )
    })

    await assertFails(
      updateDoc(doc(staffDb(), 'share_tokens', revokedToken), {
        revoked: false,
        expiresAt: future,
      }),
    )
    await assertFails(
      updateDoc(doc(staffDb(), 'share_tokens', expiredToken), {
        revoked: false,
        expiresAt: future,
      }),
    )
    const baseToken = tokenData()
    await assertFails(
      setDoc(doc(staffDb(), 'share_tokens', piiToken), {
        ...baseToken,
        payload: {
          ...baseToken.payload,
          patient: { ...baseToken.payload.patient, email: 'a@b.com' },
        },
      }),
    )
    await assertFails(
      setDoc(doc(staffDb(), 'share_tokens', 'm'.repeat(43)), {
        ...baseToken,
        payload: {
          ...baseToken.payload,
          patient: { ...baseToken.payload.patient, medicalHistory: 'Tiểu đường' },
        },
      }),
    )
  })

  it('refractions finalRx.prism sai miền giá trị bị từ chối', async () => {
    const base = refractionData({ encounterId: 'enc-prism-bad' })
    await assertFails(
      setDoc(
        doc(staffDb(), 'refractions', 'enc-prism-bad'),
        refractionData({
          encounterId: 'enc-prism-bad',
          finalRx: {
            ...base.finalRx,
            prism: { od: { power: 25, base: 'BI' }, os: null },
          },
        }),
      ),
    )
    await assertFails(
      setDoc(
        doc(staffDb(), 'refractions', 'enc-prism-base'),
        refractionData({
          encounterId: 'enc-prism-base',
          finalRx: {
            ...base.finalRx,
            prism: { od: { power: 2, base: 'BX' }, os: null },
          },
        }),
      ),
    )
  })
})

