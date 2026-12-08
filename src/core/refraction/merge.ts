/**
 * Gộp các document khúc xạ của MỘT lượt khám thành một view đọc tương thích.
 *
 * Bối cảnh: 7 doc migrate dùng id riêng `rx_<20-hex>`, mỗi doc chỉ chứa đúng
 * một tầng (`recordType` old | objective | final), tầng còn lại là object rỗng.
 * App mới ghi 1 doc `refractions/{encounterId}` đủ 3 tầng. Module này chỉ ĐỌC:
 * - Doc id === encounterId thắng tuyệt đối, bỏ qua mọi doc rx_... cùng lượt.
 * - Chỉ có doc migrate: gộp từng tầng, KHÔNG tự điền `SV_Glasses` khi null.
 *
 * Hàm thuần, không phụ thuộc Firestore/React. Metadata `isMigratedView`,
 * `sourceDocIds`, `presentLayers` chỉ sống ở tầng ứng dụng — không ghi lên
 * Firestore.
 */

import type {
  FinalRefraction,
  LensType,
  ObjectiveRefraction,
  OldRefraction,
  Refraction,
  RefractionEye,
  SubjectiveRefraction,
  WithId,
} from '../../types/firestore'
import type { RefractionWithId } from '../repositories/refraction'

export interface RefractionLayerPresence {
  old: boolean
  objective: boolean
  subjective: boolean
  final: boolean
}

/** View gộp + metadata chỉ đọc; `id` luôn là encounterId (canonical). */
export interface MergedRefraction extends WithId<Refraction> {
  isMigratedView: boolean
  sourceDocIds: string[]
  presentLayers: RefractionLayerPresence
}

function hasNumber(value: number | null | undefined): boolean {
  return typeof value === 'number' && Number.isFinite(value)
}

function hasText(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim() !== ''
}

function hasEyeData(eye: RefractionEye | null | undefined): boolean {
  return (
    !!eye && (hasNumber(eye.sph) || hasNumber(eye.cyl) || hasNumber(eye.axis))
  )
}

/** Old Rx thật = có ít nhất một trường đo/ghi chú khác null/rỗng. */
export function hasOldRxData(
  oldRx: OldRefraction | null | undefined,
): boolean {
  if (!oldRx) return false
  return (
    hasEyeData(oldRx.od) ||
    hasEyeData(oldRx.os) ||
    hasNumber(oldRx.addOd) ||
    hasNumber(oldRx.addOs) ||
    hasNumber(oldRx.pd) ||
    hasNumber(oldRx.pdNear) ||
    hasNumber(oldRx.prism?.od?.power) ||
    hasNumber(oldRx.prism?.os?.power) ||
    hasText(oldRx.vaOd) ||
    hasText(oldRx.vaOs) ||
    hasText(oldRx.note)
  )
}

/** Objective thật = có ít nhất một trường đo khác null/rỗng (method không tính). */
export function hasObjectiveData(
  objective: ObjectiveRefraction | null | undefined,
): boolean {
  if (!objective) return false
  return (
    hasEyeData(objective.od) ||
    hasEyeData(objective.os) ||
    hasText(objective.cycloplegicAgent)
  )
}

/** Subjective thật = có ít nhất một trường khác null/rỗng. */
export function hasSubjectiveData(
  subjective: SubjectiveRefraction | null | undefined,
): boolean {
  if (!subjective) return false
  return (
    hasEyeData(subjective.od) ||
    hasEyeData(subjective.os) ||
    hasText(subjective.vaOd) ||
    hasText(subjective.vaOs) ||
    hasText(subjective.trialNote)
  )
}

/** Final Rx thật = có ít nhất một trường đo/VA khác null/rỗng. */
export function hasFinalRxData(
  finalRx: FinalRefraction | null | undefined,
): boolean {
  if (!finalRx) return false
  return (
    hasEyeData(finalRx.od) ||
    hasEyeData(finalRx.os) ||
    hasNumber(finalRx.addOd) ||
    hasNumber(finalRx.addOs) ||
    hasNumber(finalRx.pdFar) ||
    hasNumber(finalRx.pdNear) ||
    hasText(finalRx.vaOd) ||
    hasText(finalRx.vaOs) ||
    hasNumber(finalRx.prism?.od?.power) ||
    hasNumber(finalRx.prism?.os?.power)
  )
}

function updatedAtMillis(
  value: { toMillis?: () => number } | null | undefined,
): number {
  if (!value) return 0
  if (typeof value.toMillis === 'function') return value.toMillis()
  return 0
}

/** Sắp xếp cũ → mới; cùng mốc thì theo id để kết quả tất định. */
function sortOldestFirst(docs: RefractionWithId[]): RefractionWithId[] {
  return [...docs].sort((a, b) => {
    const delta = updatedAtMillis(a.updatedAt) - updatedAtMillis(b.updatedAt)
    return delta !== 0 ? delta : a.id.localeCompare(b.id)
  })
}

function lastMatching<T>(
  docs: RefractionWithId[],
  pick: (doc: RefractionWithId) => T | null | undefined,
): T | null {
  let found: T | null = null
  for (const doc of docs) {
    const value = pick(doc)
    if (value !== null && value !== undefined) found = value
  }
  return found
}

function mergedInstructions(sorted: RefractionWithId[]): string {
  const fromFinal = [...sorted]
    .reverse()
    .find((doc) => doc.recordType === 'final' && hasText(doc.instructions))
  const primary = fromFinal
    ? fromFinal.instructions.trim()
    : ([...sorted].reverse().find((doc) => hasText(doc.instructions))
        ?.instructions.trim() ?? '')

  const extras: string[] = []
  for (const doc of sorted) {
    const text = doc.instructions.trim()
    if (text === '' || text === primary || extras.includes(text)) continue
    extras.push(text)
  }
  return [primary, ...extras].filter((text) => text !== '').join('\n')
}

function pickLensType(
  sorted: RefractionWithId[],
): Pick<Refraction, 'lensType' | 'lensTypeNote'> {
  let lensType: LensType | null = null
  let lensFromFinal = false
  let lensTypeNote = ''

  for (const doc of sorted) {
    if (doc.lensType !== null && doc.lensType !== undefined) {
      if (!lensFromFinal) {
        lensType = doc.lensType
        lensFromFinal = doc.recordType === 'final'
      }
    }
    if (hasText(doc.lensTypeNote)) lensTypeNote = doc.lensTypeNote!.trim()
  }
  return { lensType, lensTypeNote }
}

function presentLayersOf(rx: Refraction): RefractionLayerPresence {
  return {
    old: hasOldRxData(rx.oldRx),
    objective: hasObjectiveData(rx.objective),
    subjective: hasSubjectiveData(rx.subjective),
    final: hasFinalRxData(rx.finalRx),
  }
}

/**
 * Gộp doc migrate của một lượt khám. Trả `null` khi không có doc nào.
 * `encounterId` là id canonical; kết quả luôn có `id === encounterId`.
 */
export function mergeEncounterRefractions(
  encounterId: string,
  docs: RefractionWithId[],
): MergedRefraction | null {
  if (docs.length === 0) return null

  const live = docs.find((doc) => doc.id === encounterId)
  if (live) {
    return {
      ...live,
      isMigratedView: false,
      sourceDocIds: [live.id],
      presentLayers: presentLayersOf(live),
    }
  }

  const sorted = sortOldestFirst(docs)
  const latest = sorted[sorted.length - 1]

  const oldRx =
    lastMatching(sorted, (doc) =>
      doc.recordType === 'old' || hasOldRxData(doc.oldRx)
        ? doc.oldRx
        : null,
    ) ?? latest.oldRx
  const objective = lastMatching(sorted, (doc) =>
    doc.recordType === 'objective' || doc.objective !== null
      ? doc.objective
      : null,
  )
  const subjective = lastMatching(sorted, (doc) => doc.subjective ?? null)
  const finalRx =
    lastMatching(sorted, (doc) =>
      doc.recordType === 'final' || hasFinalRxData(doc.finalRx)
        ? doc.finalRx
        : null,
    ) ?? latest.finalRx
  const { lensType, lensTypeNote } = pickLensType(sorted)
  const contactLensSpec = lastMatching(
    sorted,
    (doc) => doc.contactLensSpec ?? null,
  )

  const merged: MergedRefraction = {
    ...latest,
    id: encounterId,
    encounterId,
    // View gộp không còn đại diện cho riêng một tầng nguồn.
    recordType: undefined,
    oldRx,
    objective,
    subjective,
    finalRx,
    lensType,
    lensTypeNote,
    contactLensSpec,
    instructions: mergedInstructions(sorted),
    isMigratedView: true,
    sourceDocIds: sorted.map((doc) => doc.id),
    presentLayers: {
      old: false,
      objective: false,
      subjective: false,
      final: false,
    },
  }
  merged.presentLayers = presentLayersOf(merged)
  return merged
}

/** Nhóm doc theo encounterId (giữ thứ tự xuất hiện) — dùng cho bước đọc. */
export function groupRefractionsByEncounter(
  docs: RefractionWithId[],
): Map<string, RefractionWithId[]> {
  const groups = new Map<string, RefractionWithId[]>()
  for (const doc of docs) {
    if (doc.encounterId === '') continue
    const group = groups.get(doc.encounterId)
    if (group) group.push(doc)
    else groups.set(doc.encounterId, [doc])
  }
  return groups
}
