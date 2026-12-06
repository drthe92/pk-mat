/**
 * Repository layer — Phase 1 scaffold, chưa có logic nghiệp vụ.
 *
 * TODO:
 * - patients: findPatientsByPhone / findPatientByCode / upsertPatient
 * - appointments: bookSlot (transaction: slot_counters + appointments)
 *                 cancelAppointment (transaction, giảm counter)
 * - encounters: createWalkInEncounter / listTodayQueue (onSnapshot)
 * - refractions + prescriptions: upsert theo encounterId
 * - medicines: listActiveMedicines (prefetch offline)
 * - shareTokens: createShareToken / revokeShareToken
 * - schedule: getClinicSchedule / getScheduleOverride / setScheduleOverride
 *
 * Nguyên tắc: UI không gọi thẳng Firestore SDK; mọi query/transaction nằm ở đây.
 */

export {}
