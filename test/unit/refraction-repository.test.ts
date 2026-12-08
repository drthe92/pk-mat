import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Timestamp } from 'firebase/firestore'
import type {
  FinalRefraction,
  OldRefraction,
  Refraction,
} from '../../src/types/firestore'
import {
  getOldRx,
  getRefraction,
  listRxHistory,
  saveRefraction,
  type RefractionSaveInput,
} from '../../src/core/repositories/refraction'
import { ClinicError } from '../../src/core/repositories/clinic'

/**
 * Repository test dùng mock Firestore tại chỗ (không cần Emulator).
 * Mock mô phỏng đúng phần query repo dùng: where ==, orderBy desc, limit.
 */
const state = vi.hoisted(() => ({
  refractions: [] as Array<{ id: string; data: unknown }>,
  encounters: [] as Array<{ id: string; data: unknown }>,
  limits: [] as number[],
  writes: [] as Array<{
    op: 'set' | 'update'
    collection: string
    id: string
    data: unknown
  }>,
  getDocsCalls: 0,
}))

vi.mock('../../src/core/firebaseClient', () => ({
  getFirebaseClient: () => ({
    db: {},
    auth: { currentUser: { uid: 'staff-1' } },
  }),
}))

vi.mock('firebase/firestore', () => {
  type Part = Record<string, unknown>
  const partsOf = (q: unknown): Part[] =>
    (q as { parts: Part[] }).parts

  function rowsFor(collection: string) {
    return collection === 'encounters' ? state.encounters : state.refractions
  }

  function snapshot(row: { id: string; data: unknown }) {
    return {
      id: row.id,
      exists: () => true,
      data: () => row.data,
    }
  }

  async function getDocs(q: unknown) {
    state.getDocsCalls += 1
    const parts = partsOf(q)
    const collection = String(
      parts.find((part) => part.kind === 'collection')?.name ?? '',
    )
    const wherePart = parts.find((part) => part.kind === 'where')
    const orderPart = parts.find((part) => part.kind === 'orderBy')
    const limitPart = parts.find((part) => part.kind === 'limit')

    let rows = rowsFor(collection).filter((row) => {
      if (!wherePart) return true
      const data = row.data as Record<string, unknown>
      return data[String(wherePart.field)] === wherePart.value
    })
    if (orderPart) {
      const field = String(orderPart.field)
      const dir = orderPart.dir === 'desc' ? -1 : 1
      rows = [...rows].sort((a, b) => {
        const left = String(
          (a.data as Record<string, unknown>)[field] ?? '',
        )
        const right = String(
          (b.data as Record<string, unknown>)[field] ?? '',
        )
        return left.localeCompare(right) * dir
      })
    }
    if (limitPart) rows = rows.slice(0, Number(limitPart.n))
    return {
      empty: rows.length === 0,
      docs: rows.map(snapshot),
    }
  }

  async function getDoc(ref: { id: string }) {
    const row = state.refractions.find((item) => item.id === ref.id)
    return row
      ? snapshot(row)
      : { id: ref.id, exists: () => false, data: () => undefined }
  }

  async function setDoc(
    ref: { collection: string; id: string },
    data: unknown,
  ) {
    state.writes.push({
      op: 'set',
      collection: ref.collection,
      id: ref.id,
      data,
    })
    const index = state.refractions.findIndex((item) => item.id === ref.id)
    if (index >= 0) state.refractions[index] = { id: ref.id, data }
    else state.refractions.push({ id: ref.id, data })
  }

  async function updateDoc(
    ref: { collection: string; id: string },
    data: unknown,
  ) {
    state.writes.push({
      op: 'update',
      collection: ref.collection,
      id: ref.id,
      data,
    })
    if (ref.collection === 'refractions') {
      const index = state.refractions.findIndex((item) => item.id === ref.id)
      if (index >= 0) {
        state.refractions[index] = {
          id: ref.id,
          data: {
            ...(state.refractions[index].data as Record<string, unknown>),
            ...(data as Record<string, unknown>),
          },
        }
      }
    }
  }

  return {
    collection: (_db: unknown, name: string) => ({
      kind: 'collection',
      name,
    }),
    doc: (_db: unknown, collectionName: string, id: string) => ({
      kind: 'doc',
      collection: collectionName,
      id,
    }),
    where: (field: string, op: string, value: unknown) => ({
      kind: 'where',
      field,
      op,
      value,
    }),
    orderBy: (field: string, dir: string) => ({
      kind: 'orderBy',
      field,
      dir,
    }),
    limit: (n: number) => {
      state.limits.push(n)
      return { kind: 'limit', n }
    },
    query: (...parts: unknown[]) => ({ kind: 'query', parts }),
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    onSnapshot: () => () => {},
    serverTimestamp: () => 'SERVER_TS',
    Timestamp: {
      fromDate: (date: Date) => ({
        toMillis: () => date.getTime(),
      }),
    },
  }
})

function stamp(ms = 0): Timestamp {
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

function rxDoc(
  encounterId: string,
  recordType: 'old' | 'objective' | 'final',
  overrides: Partial<Refraction> = {},
): Refraction {
  return {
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

function pushRx(
  id: string,
  encounterId: string,
  recordType: 'old' | 'objective' | 'final',
  overrides: Partial<Refraction> = {},
): void {
  state.refractions.push({
    id,
    data: rxDoc(encounterId, recordType, overrides),
  })
}

function saveInput(overrides: Partial<RefractionSaveInput> = {}): RefractionSaveInput {
  return {
    patientId: 'p1',
    visitDate: '2026-06-02',
    oldRx: emptyOldRx(),
    objective: null,
    subjective: null,
    finalRx: {
      ...emptyFinalRx(),
      od: eye(-2, -0.5, 180),
      os: eye(-2, -0.5, 180),
      pdFar: 62,
      vaOd: '10/10',
      vaOs: '10/10',
    },
    lensType: 'Progressive',
    lensTypeNote: '',
    contactLensSpec: null,
    instructions: '',
    ...overrides,
  }
}

beforeEach(() => {
  state.refractions.length = 0
  state.encounters.length = 0
  state.limits.length = 0
  state.writes.length = 0
  state.getDocsCalls = 0
})

describe('getRefraction — fast-path rồi fallback gộp', () => {
  it('có doc chuẩn thì đúng 1 read getDoc, bỏ qua rx_... cùng lượt', async () => {
    state.refractions.push({
      id: 'enc1',
      data: rxDoc('enc1', 'final', {
        version: 2,
        finalRx: {
          ...emptyFinalRx(),
          od: eye(-2, -0.5, 90),
          vaOd: '10/10',
        },
      }),
    })
    pushRx('rx_old', 'enc1', 'old', {
      oldRx: { ...emptyOldRx(), od: eye(-9) },
    })

    const view = await getRefraction('enc1')

    expect(view?.id).toBe('enc1')
    expect(view?.finalRx.od.sph).toBe(-2)
    expect(state.getDocsCalls).toBe(0)
  })

  it('chưa có doc chuẩn thì fallback query encounterId và gộp 3 tầng', async () => {
    pushRx('rx_old', 'enc2', 'old', {
      visitDate: '2026-05-01',
      oldRx: { ...emptyOldRx(), od: eye(-1), pd: 62 },
      updatedAt: stamp(1),
    })
    pushRx('rx_obj', 'enc2', 'objective', {
      visitDate: '2026-05-01',
      objective: { method: 'retinoscopy', od: eye(-1.5), os: eye(-1.5) },
      updatedAt: stamp(2),
    })
    pushRx('rx_final', 'enc2', 'final', {
      visitDate: '2026-05-01',
      finalRx: {
        ...emptyFinalRx(),
        od: eye(-2, -0.5, 180),
        vaOd: '10/10',
      },
      lensType: 'Progressive',
      updatedAt: stamp(3),
    })

    const view = await getRefraction('enc2')

    expect(state.getDocsCalls).toBe(1)
    expect(view?.id).toBe('enc2')
    expect(view?.oldRx.od.sph).toBe(-1)
    expect(view?.objective?.method).toBe('retinoscopy')
    expect(view?.finalRx.od.sph).toBe(-2)
    expect(view?.lensType).toBe('Progressive')
    const merged = view as unknown as {
      isMigratedView: boolean
      sourceDocIds: string[]
    }
    expect(merged.isMigratedView).toBe(true)
    expect(merged.sourceDocIds).toHaveLength(3)
  })

  it('không có doc nào → null', async () => {
    expect(await getRefraction('enc-missing')).toBeNull()
  })
})

describe('getOldRx — bỏ qua doc old/objective lẻ, chỉ nhận Final Rx thật', () => {
  it('lượt mới hơn chỉ có old/objective thì lùi về lượt có final', async () => {
    pushRx('rx_a_old', 'encA', 'old', {
      visitDate: '2026-06-01',
      oldRx: { ...emptyOldRx(), od: eye(-1) },
    })
    pushRx('rx_a_obj', 'encA', 'objective', {
      visitDate: '2026-06-01',
      objective: { method: 'other', od: eye(-1.25), os: eye(-1.25) },
    })
    pushRx('rx_b_old', 'encB', 'old', {
      visitDate: '2026-05-01',
      oldRx: { ...emptyOldRx(), od: eye(-3) },
    })
    pushRx('rx_b_final', 'encB', 'final', {
      visitDate: '2026-05-01',
      finalRx: {
        ...emptyFinalRx(),
        od: eye(-3),
        vaOd: '10/10',
      },
    })

    const latest = await getOldRx('p1')

    expect(latest?.id).toBe('encB')
    expect(latest?.finalRx.od.sph).toBe(-3)
    expect(state.limits.at(-1)).toBe(15)
  })

  it('excludeEncounterId bỏ đúng lượt hiện tại; chỉ còn old/objective → null', async () => {
    pushRx('rx_a_old', 'encA', 'old', {
      oldRx: { ...emptyOldRx(), od: eye(-1) },
    })
    pushRx('rx_b_final', 'encB', 'final', {
      visitDate: '2026-05-01',
      finalRx: { ...emptyFinalRx(), od: eye(-3), vaOd: '10/10' },
    })

    expect(await getOldRx('p1', 'encB')).toBeNull()
    expect((await getOldRx('p1', 'encA'))?.id).toBe('encB')
  })
})

describe('listRxHistory — gộp lượt, không trùng ngày, giảm dần', () => {
  it('3 doc của một lượt chỉ thành 1 dòng; ngày trùng không lặp', async () => {
    pushRx('rx_a_old', 'encA', 'old', {
      visitDate: '2026-06-01',
      oldRx: { ...emptyOldRx(), od: eye(-1) },
      updatedAt: stamp(1),
    })
    pushRx('rx_a_obj', 'encA', 'objective', {
      visitDate: '2026-06-01',
      objective: { method: 'other', od: eye(-1.25), os: eye(-1.25) },
      updatedAt: stamp(2),
    })
    pushRx('rx_a_final', 'encA', 'final', {
      visitDate: '2026-06-01',
      finalRx: { ...emptyFinalRx(), od: eye(-2), vaOd: '10/10' },
      lensType: 'Progressive',
      updatedAt: stamp(3),
    })
    // Lượt khác trùng ngày — chỉ giữ 1 dòng cho ngày 2026-06-01.
    pushRx('rx_c_final', 'encC', 'final', {
      visitDate: '2026-06-01',
      finalRx: { ...emptyFinalRx(), od: eye(-4), vaOd: '9/10' },
      updatedAt: stamp(4),
    })
    pushRx('rx_b_final', 'encB', 'final', {
      visitDate: '2026-05-01',
      finalRx: { ...emptyFinalRx(), od: eye(-3), vaOd: '10/10' },
      updatedAt: stamp(5),
    })
    // Lượt chỉ có Old Rx: vẫn là một dòng lịch sử nhưng finalRx null.
    pushRx('rx_d_old', 'encD', 'old', {
      visitDate: '2026-04-01',
      oldRx: { ...emptyOldRx(), od: eye(-0.5) },
      updatedAt: stamp(6),
    })

    state.encounters.push(
      {
        id: 'encA',
        data: {
          patientId: 'p1',
          visitDate: '2026-06-01',
          diagnoses: [{ name: 'Cận thị' }],
        },
      },
      {
        id: 'encC',
        data: {
          patientId: 'p1',
          visitDate: '2026-06-01',
          diagnoses: [{ name: 'Loạn thị' }],
        },
      },
      {
        id: 'encB',
        data: {
          patientId: 'p1',
          visitDate: '2026-05-01',
          diagnoses: [{ name: 'Viễn thị' }],
        },
      },
    )

    const history = await listRxHistory('p1', '2026-07-01', 5)

    expect(history.map((item) => item.visitDate)).toEqual([
      '2026-06-01',
      '2026-05-01',
      '2026-04-01',
    ])
    // Ghép chẩn đoán theo encounterId, không nhầm encounter trùng ngày.
    expect(history[0].diagnoses).toEqual(['Cận thị'])
    expect(history[1].diagnoses).toEqual(['Viễn thị'])
    expect(history[0].finalRx?.od.sph).toBe(-2)
    expect(history[0].lensType).toBe('Progressive')
    expect(history[2].finalRx).toBeNull()
    expect(history[2].lensType).toBeNull()
    expect(state.limits.at(-2)).toBe(20)
  })

  it('lọc đúng beforeVisitDate (không lấy lượt hiện tại)', async () => {
    pushRx('rx_a_final', 'encA', 'final', {
      visitDate: '2026-06-01',
      finalRx: { ...emptyFinalRx(), od: eye(-2), vaOd: '10/10' },
    })
    pushRx('rx_b_final', 'encB', 'final', {
      visitDate: '2026-05-01',
      finalRx: { ...emptyFinalRx(), od: eye(-3), vaOd: '10/10' },
    })

    const history = await listRxHistory('p1', '2026-06-01', 5)

    expect(history.map((item) => item.visitDate)).toEqual(['2026-05-01'])
  })
})

describe('saveRefraction — canonize-on-write', () => {
  it('chưa có doc chuẩn → tạo refractions/{encounterId} version 1, không đụng rx_...', async () => {
    pushRx('rx_old', 'enc1', 'old', {
      oldRx: { ...emptyOldRx(), od: eye(-1) },
    })
    const legacyBefore = JSON.stringify(state.refractions)

    const saved = await saveRefraction('enc1', saveInput(), 1)

    expect(saved.id).toBe('enc1')
    expect(saved.version).toBe(1)
    const write = state.writes.find(
      (item) => item.op === 'set' && item.collection === 'refractions',
    )
    expect(write?.id).toBe('enc1')
    const writeData = write?.data as
      | { lensType?: string; version?: number }
      | undefined
    expect(writeData?.lensType).toBe('Progressive')
    expect(writeData?.version).toBe(1)
    // Doc migrate gốc còn nguyên.
    const legacyAfter = JSON.stringify(
      state.refractions.filter((item) => item.id.startsWith('rx_')),
    )
    expect(legacyAfter).toBe(legacyBefore)
  })

  it('đã có doc chuẩn → update và tăng version như luồng cũ', async () => {
    state.refractions.push({
      id: 'enc1',
      data: rxDoc('enc1', 'final', {
        version: 3,
        finalRx: { ...emptyFinalRx(), od: eye(-1), vaOd: '10/10' },
        lensType: 'SV_Glasses',
      }),
    })

    const saved = await saveRefraction('enc1', saveInput(), 3)

    expect(saved.version).toBe(4)
    expect(
      state.writes.some(
        (item) => item.op === 'update' && item.collection === 'refractions',
      ),
    ).toBe(true)
  })

  it('lensType null/rỗng bị chặn, không ghi gì', async () => {
    await expect(
      saveRefraction(
        'enc1',
        saveInput({ lensType: null as unknown as 'Progressive' }),
        0,
      ),
    ).rejects.toBeInstanceOf(ClinicError)
    expect(state.writes).toHaveLength(0)
  })
})
