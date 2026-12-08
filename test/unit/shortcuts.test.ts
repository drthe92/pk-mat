import { describe, expect, it } from 'vitest'
import { dispatchShortcut } from '../../src/core/shortcuts/dispatch'
import {
  BLACKLISTED_COMBOS,
  SHORTCUT_REGISTRY,
  formatComboLabel,
  isBlacklistedCombo,
  matchShortcut,
  resolveShortcut,
} from '../../src/core/shortcuts/registry'
import type {
  KeyCombo,
  KeyboardEventLike,
  ShortcutDefinition,
} from '../../src/core/shortcuts/types'
import {
  formatVisitSavedMessage,
  visitSavePlan,
} from '../../src/core/shortcuts/visit'

function key(
  code: string,
  overrides: Omit<Partial<KeyboardEventLike>, 'code'> = {},
): KeyboardEventLike {
  return { code, ...overrides }
}

function comboSignature(combo: KeyCombo): string {
  return [
    combo.ctrl ? 'ctrl' : '',
    combo.alt ? 'alt' : '',
    combo.shift ? 'shift' : '',
    combo.meta ? 'meta' : '',
    combo.code,
    combo.key ?? '',
  ].join('|')
}

describe('shortcut registry — không trùng phím', () => {
  it('không trùng phím trong cùng một scope', () => {
    const seen = new Map<string, string>()

    for (const definition of SHORTCUT_REGISTRY) {
      for (const combo of definition.combos) {
        const signature = `${definition.scope}|${comboSignature(combo)}`
        expect(
          seen.has(signature),
          `${definition.id} trùng với ${seen.get(signature)}`,
        ).toBe(false)
        seen.set(signature, definition.id)
      }
    }
  })

  it('không trùng phím giữa global và các scope màn hình', () => {
    const globalCombos = new Set(
      SHORTCUT_REGISTRY.filter((definition) => definition.scope === 'global')
        .flatMap((definition) => definition.combos)
        .map(comboSignature),
    )

    for (const definition of SHORTCUT_REGISTRY) {
      if (definition.scope === 'global') continue
      for (const combo of definition.combos) {
        expect(
          globalCombos.has(comboSignature(combo)),
          `${definition.id} trùng phím global`,
        ).toBe(false)
      }
    }
  })

  it('không phím nào thuộc blacklist', () => {
    expect(BLACKLISTED_COMBOS.length).toBeGreaterThan(0)

    for (const definition of SHORTCUT_REGISTRY) {
      for (const combo of definition.combos) {
        expect(
          isBlacklistedCombo(combo),
          `${definition.id} dùng phím bị cấm ${formatComboLabel(combo)}`,
        ).toBe(false)
      }
    }

    // Các mẫu blacklist quan trọng vẫn bắt đúng.
    expect(isBlacklistedCombo({ code: 'KeyW', ctrl: true })).toBe(true)
    expect(isBlacklistedCombo({ code: 'KeyS', ctrl: true, shift: true })).toBe(
      true,
    )
    expect(isBlacklistedCombo({ code: 'KeyS', alt: true, shift: true })).toBe(
      true,
    )
    expect(isBlacklistedCombo({ code: 'Numpad1', alt: true })).toBe(true)
    expect(isBlacklistedCombo({ code: 'KeyZ', meta: true })).toBe(true)
    // Các phím đã duyệt không bị chặn nhầm.
    expect(isBlacklistedCombo({ code: 'KeyS', ctrl: true })).toBe(false)
    expect(isBlacklistedCombo({ code: 'KeyN', alt: true })).toBe(false)
    expect(isBlacklistedCombo({ code: 'Digit1', alt: true })).toBe(false)
  })
})

describe('matchShortcut — khớp theo e.code và scope', () => {
  it('khớp đúng phím theo code, không theo key', () => {
    expect(
      matchShortcut(key('KeyS', { ctrlKey: true }), ['visit', 'global'], false)
        ?.id,
    ).toBe('visit.save')

    // key khác nhưng code đúng vẫn khớp.
    expect(
      matchShortcut(
        { code: 'KeyS', key: 'x', ctrlKey: true },
        ['visit'],
        false,
      )?.id,
    ).toBe('visit.save')

    expect(
      matchShortcut(key('KeyN', { altKey: true }), ['dashboard'], false)?.id,
    ).toBe('dashboard.new')
  })

  it('phím của màn hình khác trả null và không preventDefault', () => {
    let prevented = false
    const event: KeyboardEventLike & { preventDefault: () => void } = {
      ...key('KeyR', { altKey: true }),
      preventDefault: () => {
        prevented = true
      },
    }

    expect(matchShortcut(event, ['visit', 'global'], false)).toBeNull()
    expect(prevented).toBe(false)

    // Cùng phím nhưng đúng scope dashboard thì khớp.
    expect(
      matchShortcut(key('KeyR', { altKey: true }), ['dashboard'], false)?.id,
    ).toBe('dashboard.refresh')
  })

  it('Alt+Digit1 hợp lệ, Alt+Numpad1 bị bỏ qua', () => {
    expect(
      matchShortcut(key('Digit1', { altKey: true }), ['dashboard'], false)?.id,
    ).toBe('dashboard.openFirst')

    expect(
      matchShortcut(key('Numpad1', { altKey: true }), ['dashboard'], false),
    ).toBeNull()
  })
})

describe('ưu tiên modal > screen > global và khóa phiên', () => {
  const definition = (
    id: ShortcutDefinition['id'],
    scope: ShortcutDefinition['scope'],
  ): ShortcutDefinition => ({
    id,
    scope,
    label: id,
    description: id,
    allowInInput: true,
    combos: [{ code: 'KeyS', ctrl: true }],
  })

  const registry: readonly ShortcutDefinition[] = [
    definition('help.toggle', 'modal'),
    definition('visit.save', 'visit'),
    definition('global.home', 'global'),
  ]

  const event = key('KeyS', { ctrlKey: true })

  it('chọn scope ưu tiên cao nhất đang hoạt động', () => {
    expect(
      matchShortcut(event, ['modal', 'visit', 'global'], false, registry)?.scope,
    ).toBe('modal')
    expect(matchShortcut(event, ['visit', 'global'], false, registry)?.scope).toBe(
      'visit',
    )
    expect(matchShortcut(event, ['global'], false, registry)?.scope).toBe(
      'global',
    )
  })

  it('locked=true hoặc chưa đăng nhập → null', () => {
    const options = {
      activeScopes: ['visit', 'global'] as const,
      isEditable: false,
    }

    expect(resolveShortcut(event, { ...options, locked: true })).toBeNull()
    expect(resolveShortcut(event, { ...options, signedIn: false })).toBeNull()
    expect(
      resolveShortcut(event, { ...options, locked: false, signedIn: true })?.id,
    ).toBe('visit.save')
  })
})

describe('cổng công khai — book/lookup khi chưa đăng nhập', () => {
  it('book/lookup vẫn khớp khi signedIn=false', () => {
    expect(
      resolveShortcut(key('Enter', { ctrlKey: true }), {
        activeScopes: ['book'],
        isEditable: true,
        signedIn: false,
      })?.id,
    ).toBe('book.submit')
    expect(
      resolveShortcut(key('KeyP', { ctrlKey: true }), {
        activeScopes: ['lookup'],
        isEditable: true,
        signedIn: false,
      })?.id,
    ).toBe('lookup.print')
  })

  it('global staff vẫn tắt khi chưa đăng nhập, bật khi đã đăng nhập', () => {
    const home = key('Digit0', { altKey: true })
    const lock = key('KeyL', { altKey: true })

    expect(
      resolveShortcut(home, {
        activeScopes: ['global'],
        isEditable: false,
        signedIn: false,
      }),
    ).toBeNull()
    expect(
      resolveShortcut(lock, {
        activeScopes: ['global'],
        isEditable: false,
        signedIn: false,
      }),
    ).toBeNull()
    expect(
      resolveShortcut(home, {
        activeScopes: ['global'],
        isEditable: false,
        signedIn: true,
      })?.id,
    ).toBe('global.home')
  })
})

describe('dispatchShortcut — chỉ preventDefault khi có handler active', () => {
  function fakeEvent(
    code: string,
    overrides: Omit<Partial<KeyboardEventLike>, 'code'> = {},
  ) {
    let prevented = false
    const event = {
      ...key(code, overrides),
      preventDefault: () => {
        prevented = true
      },
    } as unknown as KeyboardEvent
    return { event, wasPrevented: () => prevented }
  }

  it('không có handler → false và không preventDefault', () => {
    const { event, wasPrevented } = fakeEvent('KeyS', { ctrlKey: true })

    expect(
      dispatchShortcut(event, {
        activeScopes: ['reception'],
        isEditable: false,
        signedIn: true,
        getHandler: () => undefined,
      }),
    ).toBe(false)
    expect(wasPrevented()).toBe(false)
  })

  it('phím không khớp scope → false và không preventDefault', () => {
    const { event, wasPrevented } = fakeEvent('KeyR')

    expect(
      dispatchShortcut(event, {
        activeScopes: ['reception'],
        isEditable: false,
        signedIn: true,
        getHandler: () => () => {},
      }),
    ).toBe(false)
    expect(wasPrevented()).toBe(false)
  })

  it('có handler → preventDefault và gọi đúng handler', () => {
    const { event, wasPrevented } = fakeEvent('KeyS', { ctrlKey: true })
    let calls = 0

    expect(
      dispatchShortcut(event, {
        activeScopes: ['reception'],
        isEditable: false,
        signedIn: true,
        getHandler: (scope, id) => {
          expect(scope).toBe('reception')
          expect(id).toBe('reception.submit')
          return () => {
            calls += 1
          }
        },
      }),
    ).toBe(true)
    expect(wasPrevented()).toBe(true)
    expect(calls).toBe(1)
  })
})

describe('chặn trong ô nhập và sự kiện IME', () => {
  it('? bị chặn trong ô nhập, Ctrl+/ vẫn mở bảng phím tắt', () => {
    const questionMark = key('Slash', { shiftKey: true, key: '?' })

    expect(matchShortcut(questionMark, ['global'], true)).toBeNull()
    expect(matchShortcut(questionMark, ['global'], false)?.id).toBe(
      'help.toggle',
    )
    expect(
      matchShortcut(key('Slash', { ctrlKey: true }), ['global'], true)?.id,
    ).toBe('help.toggle')
  })

  it('các ngoại lệ an toàn vẫn chạy trong ô nhập', () => {
    expect(matchShortcut(key('Escape'), ['global'], true)?.id).toBe(
      'global.escape',
    )
    expect(
      matchShortcut(key('KeyS', { ctrlKey: true }), ['visit'], true)?.id,
    ).toBe('visit.save')
    expect(matchShortcut(key('F2'), ['reception'], true)?.id).toBe(
      'reception.focusPhone',
    )
    expect(
      matchShortcut(key('KeyR', { altKey: true }), ['dashboard'], true)?.id,
    ).toBe('dashboard.refresh')
  })

  it('bỏ qua khi composing, keyCode 229, AltGraph hoặc repeat', () => {
    const save = key('KeyS', { ctrlKey: true })

    expect(
      matchShortcut({ ...save, isComposing: true }, ['visit'], false),
    ).toBeNull()
    expect(
      matchShortcut({ ...save, keyCode: 229 }, ['visit'], false),
    ).toBeNull()
    expect(
      matchShortcut(
        { ...save, getModifierState: (name) => name === 'AltGraph' },
        ['visit'],
        false,
      ),
    ).toBeNull()
    expect(matchShortcut({ ...save, repeat: true }, ['visit'], false)).toBeNull()
  })
})

describe('formatComboLabel', () => {
  it('hiển thị nhãn thân thiện', () => {
    expect(formatComboLabel({ code: 'KeyS', ctrl: true })).toBe('Ctrl+S')
    expect(formatComboLabel({ code: 'Digit1', alt: true })).toBe('Alt+1')
    expect(formatComboLabel({ code: 'Escape' })).toBe('Esc')
    expect(formatComboLabel({ code: 'BracketLeft', alt: true })).toBe('Alt+[')
    expect(formatComboLabel({ code: 'Slash', key: '?', shift: true })).toBe('?')
  })
})

describe('visit — lưu thông minh theo khối dirty', () => {
  it('chỉ lưu khối dirty, đúng thứ tự an toàn', () => {
    expect(
      visitSavePlan({
        admin: true,
        clinical: false,
        refraction: true,
        prescription: true,
      }),
    ).toEqual(['admin', 'refraction', 'prescription'])

    expect(
      visitSavePlan({
        admin: false,
        clinical: true,
        refraction: false,
        prescription: false,
      }),
    ).toEqual(['clinical'])
  })

  it('không có khối dirty → không lưu gì', () => {
    expect(
      visitSavePlan({
        admin: false,
        clinical: false,
        refraction: false,
        prescription: false,
      }),
    ).toEqual([])
  })

  it('toast tổng hợp đúng mẫu "Đã lưu: … (HH:mm)"', () => {
    expect(
      formatVisitSavedMessage(
        ['admin', 'clinical'],
        new Date('2026-12-08T03:05:00Z'),
      ),
    ).toBe('Đã lưu: Hành chính, Lâm sàng (10:05)')
    expect(formatVisitSavedMessage([], new Date())).toBe(
      'Không có thay đổi cần lưu.',
    )
  })
})
