import { describe, expect, it } from 'vitest'
import {
  groupRefractionsByEncounter,
  hasFinalRxData,
  hasObjectiveData,
  hasOldRxData,
  mergeEncounterRefractions,
} from '../../src/core/refraction/merge'
import type { Timestamp } from 'firebase/firestore'
import type {
  FinalRefraction,
  OldRefraction,
  Refraction,
} from '../../src/types/firestore'
import type { RefractionWithId } from '../../src/core/repositories/refraction'

function stamp(ms: number): Timestamp {
  return { toMillis: () => ms } as unknown as Timestamp
}

function eye(
  sph: number | null = null,
  cyl: number | null = null,
  axis: number | null = null,
) {
  return { sph, cyl, axis }
}

function emptyOldRx(): OldRefraction {
  return {
    od: eye(),
    os: eye(),
    addOd: null,
    addOs: null,
    pd: null,
    pdNear: null,
  }
}

function emptyFinalRx(): FinalRefraction {
  return {
    od: eye(),
    os: eye(),
    addOd: null,
    addOs: null,
    pdFar: null,
    pdNear: null,
    vaOd: '',
    vaOs: '',
    prism: null,
  }
}

function doc(
  id: string,
  encounterId: string,
  recordType: 'old' | 'objective' | 'final',
  overrides: Partial<Refraction> = {},
): RefractionWithId {
  return {
    id,
    encounterId,
    patientId: 'p1',
    visitDate: '2026-01-01',
    recordType,
    version: 1,
    oldRx: emptyOldRx(),
    objective: null,
    finalRx: emptyFinalRx(),
    lensType: null,
    lensTypeNote: '',
    instructions: '',
    contactLensSpec: null,
    optometristUid: 'migration',
    createdAt: stamp(0),
    updatedAt: stamp(0),
    updatedBy: 'migration',
    ...overrides,
  }
}

describe('mergeEncounterRefractions — doc live thắng doc migrate', () => {
  it('doc id === encounterId bỏ qua 3 doc rx_... cùng lượt', () => {
    const live = doc('enc1', 'enc1', 'final', {
      lensType: 'Progressive',
      finalRx: {
        ...emptyFinalRx(),
        od: eye(-2, -0.5, 90),
        os: eye(-2, -0.5, 90),
        vaOd: '10/10',
        vaOs: '10/10',
      },
    })
    const migrated = [
      doc('rx_a', 'enc1', 'old', {
        oldRx: { ...emptyOldRx(), od: eye(-9, null, null) },
      }),
      doc('rx_b', 'enc1', 'objective', {
        objective: { method: 'other', od: eye(-3), os: eye(-3) },
      }),
      doc('rx_c', 'enc1', 'final', {
        finalRx: { ...emptyFinalRx(), od: eye(-9), vaOd: '1/10' },
      }),
    ]

    const merged = mergeEncounterRefractions('enc1', [live, ...migrated])

    expect(merged?.id).toBe('enc1')
    expect(merged?.isMigratedView).toBe(false)
    expect(merged?.sourceDocIds).toEqual(['enc1'])
    expect(merged?.finalRx.od.sph).toBe(-2)
    expect(merged?.finalRx.vaOd).toBe('10/10')
    expect(merged?.oldRx.od.sph).toBeNull()
  })
})

describe('mergeEncounterRefractions — gộp 3 doc migrate lẻ', () => {
  it('old + objective + final thành một bản đủ 4 tầng', () => {
    const merged = mergeEncounterRefractions('enc2', [
      doc('rx_old', 'enc2', 'old', {
        oldRx: { ...emptyOldRx(), od: eye(-1, -0.5, 180), pd: 62 },
        updatedAt: stamp(1),
        instructions: 'Bỏ kính khi ngủ',
      }),
      doc('rx_obj', 'enc2', 'objective', {
        objective: {
          method: 'retinoscopy',
          od: eye(-1.25, -0.5, 180),
          os: eye(-1.25, -0.5, 180),
        },
        updatedAt: stamp(2),
      }),
      doc('rx_final', 'enc2', 'final', {
        lensType: 'Progressive',
        finalRx: {
          ...emptyFinalRx(),
          od: eye(-1.5, -0.5, 180),
          os: eye(-1.5, -0.5, 180),
          addOd: 2,
          addOs: 2,
          pdFar: 63,
          vaOd: '10/10',
          vaOs: '10/10',
        },
        updatedAt: stamp(3),
        instructions: 'Đeo thường xuyên',
      }),
    ])

    expect(merged).not.toBeNull()
    expect(merged?.isMigratedView).toBe(true)
    expect(merged?.id).toBe('enc2')
    expect(merged?.sourceDocIds).toHaveLength(3)
    expect(merged?.presentLayers).toEqual({
      old: true,
      objective: true,
      subjective: false,
      final: true,
    })
    expect(merged?.oldRx.od.sph).toBe(-1)
    expect(merged?.oldRx.pd).toBe(62)
    expect(merged?.objective?.method).toBe('retinoscopy')
    expect(merged?.finalRx.od.sph).toBe(-1.5)
    expect(merged?.finalRx.addOd).toBe(2)
    expect(merged?.lensType).toBe('Progressive')
  })
})

describe('hasFinalRxData — tầng rỗng không được coi là Final Rx', () => {
  it('chỉ có doc old thì final rỗng và presentLayers.final false', () => {
    const oldOnly = mergeEncounterRefractions('enc3', [
      doc('rx_old', 'enc3', 'old', {
        oldRx: { ...emptyOldRx(), od: eye(-1, null, null) },
      }),
    ])
    expect(oldOnly?.presentLayers.final).toBe(false)
    expect(hasFinalRxData(oldOnly?.finalRx)).toBe(false)
    expect(oldOnly?.presentLayers.old).toBe(true)
  })

  it('chỉ có doc objective thì final vẫn rỗng', () => {
    const objectiveOnly = mergeEncounterRefractions('enc3b', [
      doc('rx_obj', 'enc3b', 'objective', {
        objective: { method: 'other', od: eye(-1), os: eye(-1) },
      }),
    ])
    expect(objectiveOnly?.presentLayers.final).toBe(false)
    expect(hasFinalRxData(objectiveOnly?.finalRx)).toBe(false)
    expect(hasObjectiveData(objectiveOnly?.objective)).toBe(true)
  })
})

describe('lensType null — không tự điền SV_Glasses', () => {
  it('4 doc lensType null giữ nguyên null', () => {
    const merged = mergeEncounterRefractions('enc4', [
      doc('rx_1', 'enc4', 'old', {
        oldRx: { ...emptyOldRx(), od: eye(-1) },
      }),
      doc('rx_2', 'enc4', 'objective', {
        objective: { method: 'other', od: eye(-1), os: eye(-1) },
      }),
      doc('rx_3', 'enc4', 'final', {
        finalRx: { ...emptyFinalRx(), od: eye(-1), vaOd: '10/10' },
      }),
      doc('rx_4', 'enc4', 'final', {
        finalRx: { ...emptyFinalRx(), os: eye(-1), vaOs: '10/10' },
      }),
    ])

    expect(merged?.lensType).toBeNull()
    expect(JSON.stringify(merged)).not.toContain('SV_Glasses')
  })
})

describe('instructions — ưu tiên final, nối ghi chú khác', () => {
  it('nối bằng xuống dòng và không lặp nội dung', () => {
    const merged = mergeEncounterRefractions('enc5', [
      doc('rx_old', 'enc5', 'old', {
        oldRx: { ...emptyOldRx(), od: eye(-1) },
        instructions: 'Bỏ kính khi ngủ',
        updatedAt: stamp(1),
      }),
      doc('rx_obj', 'enc5', 'objective', {
        objective: { method: 'other', od: eye(-1), os: eye(-1) },
        instructions: 'Bỏ kính khi ngủ',
        updatedAt: stamp(2),
      }),
      doc('rx_final', 'enc5', 'final', {
        finalRx: { ...emptyFinalRx(), od: eye(-1), vaOd: '10/10' },
        instructions: 'Đeo thường xuyên',
        updatedAt: stamp(3),
      }),
    ])

    expect(merged?.instructions).toBe('Đeo thường xuyên\nBỏ kính khi ngủ')
  })
})

describe('groupRefractionsByEncounter — không trộn lượt khác', () => {
  it('nhóm đúng encounter và bỏ qua doc objective khi tìm Old Rx', () => {
    const docs = [
      doc('rx_a_old', 'encA', 'old', {
        oldRx: { ...emptyOldRx(), od: eye(-1) },
        updatedAt: stamp(1),
      }),
      doc('rx_a_obj', 'encA', 'objective', {
        objective: { method: 'other', od: eye(-2), os: eye(-2) },
        updatedAt: stamp(2),
      }),
      doc('rx_b_final', 'encB', 'final', {
        finalRx: { ...emptyFinalRx(), od: eye(-5), vaOd: '10/10' },
        updatedAt: stamp(3),
      }),
      doc('rx_b_old', 'encB', 'old', {
        oldRx: { ...emptyOldRx(), od: eye(-4) },
        updatedAt: stamp(4),
      }),
    ]

    const groups = groupRefractionsByEncounter(docs)
    expect(groups.get('encA')?.map((item) => item.id)).toEqual([
      'rx_a_old',
      'rx_a_obj',
    ])
    expect(groups.get('encB')?.map((item) => item.id)).toEqual([
      'rx_b_final',
      'rx_b_old',
    ])

    const encA = mergeEncounterRefractions('encA', groups.get('encA') ?? [])
    const encB = mergeEncounterRefractions('encB', groups.get('encB') ?? [])
    expect(encA?.sourceDocIds).toEqual(['rx_a_old', 'rx_a_obj'])
    expect(encA?.finalRx.od.sph).toBeNull()
    expect(encA?.objective?.od.sph).toBe(-2)
    expect(encB?.finalRx.od.sph).toBe(-5)
    expect(encB?.oldRx.od.sph).toBe(-4)

    const oldCandidates = (groups.get('encA') ?? []).filter(
      (item) => item.recordType === 'old' || hasOldRxData(item.oldRx),
    )
    expect(oldCandidates.map((item) => item.id)).toEqual(['rx_a_old'])
    expect(
      hasOldRxData(
        groups.get('encA')?.find((item) => item.recordType === 'objective')
          ?.oldRx,
      ),
    ).toBe(false)
  })
})
