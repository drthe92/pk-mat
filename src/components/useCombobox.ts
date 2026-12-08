/**
 * Logic combobox dùng chung (WAI-ARIA combobox/listbox).
 * Phần phím được tách thành hàm thuần `resolveComboboxKey` để test không cần DOM.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'

export interface ComboboxKeyInput {
  key: string
  isComposing: boolean
  /** Một số trình duyệt gửi keyCode 229 khi đang gõ Telex/VNI. */
  keyCode?: number
  isOpen: boolean
  activeIndex: number
  optionCount: number
}

export interface ComboboxKeyResult {
  handled: boolean
  preventDefault: boolean
  stopPropagation: boolean
  isOpen: boolean
  activeIndex: number
  /** Index cần chọn; null = không chọn. */
  selectIndex: number | null
}

function unchanged(input: ComboboxKeyInput): ComboboxKeyResult {
  return {
    handled: false,
    preventDefault: false,
    stopPropagation: false,
    isOpen: input.isOpen,
    activeIndex: input.activeIndex,
    selectIndex: null,
  }
}

export function resolveComboboxKey(
  input: ComboboxKeyInput,
): ComboboxKeyResult {
  // Đang gõ Telex/VNI: không được coi Enter/↑/↓ là chọn.
  if (input.isComposing || input.keyCode === 229) return unchanged(input)

  const count = input.optionCount
  // activeIndex có thể cũ hơn danh sách vừa lọc; coi như chưa chọn.
  const activeIndex = input.activeIndex >= count ? -1 : input.activeIndex

  if (!input.isOpen) {
    if (input.key === 'ArrowDown' || input.key === 'ArrowUp') {
      if (count === 0) return unchanged(input)
      return {
        handled: true,
        preventDefault: true,
        stopPropagation: true,
        isOpen: true,
        activeIndex: input.key === 'ArrowDown' ? 0 : count - 1,
        selectIndex: null,
      }
    }
    return unchanged(input)
  }

  switch (input.key) {
    case 'ArrowDown': {
      if (count === 0) return unchanged(input)
      const next = activeIndex < 0 ? 0 : (activeIndex + 1) % count
      return {
        handled: true,
        preventDefault: true,
        stopPropagation: true,
        isOpen: true,
        activeIndex: next,
        selectIndex: null,
      }
    }
    case 'ArrowUp': {
      if (count === 0) return unchanged(input)
      const next = activeIndex <= 0 ? count - 1 : activeIndex - 1
      return {
        handled: true,
        preventDefault: true,
        stopPropagation: true,
        isOpen: true,
        activeIndex: next,
        selectIndex: null,
      }
    }
    case 'Enter': {
      if (count === 0 || activeIndex < 0) {
        return {
          handled: true,
          preventDefault: true,
          stopPropagation: true,
          isOpen: false,
          activeIndex: -1,
          selectIndex: null,
        }
      }
      return {
        handled: true,
        preventDefault: true,
        stopPropagation: true,
        isOpen: false,
        activeIndex: -1,
        selectIndex: activeIndex,
      }
    }
    case 'Escape':
      return {
        handled: true,
        preventDefault: true,
        stopPropagation: true,
        isOpen: false,
        activeIndex: -1,
        selectIndex: null,
      }
    case 'Tab':
      // Đóng nhưng KHÔNG chặn Tab để người dùng chuyển ô bình thường.
      return {
        handled: true,
        preventDefault: false,
        stopPropagation: false,
        isOpen: false,
        activeIndex: -1,
        selectIndex: null,
      }
    default:
      return unchanged(input)
  }
}

export interface UseComboboxOptions {
  optionCount: number
  onSelect: (index: number) => void
  onClose?: () => void
  containerRef?: RefObject<HTMLElement | null>
}

export function useCombobox({
  optionCount,
  onSelect,
  onClose,
  containerRef,
}: UseComboboxOptions) {
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const composingRef = useRef(false)

  const close = useCallback(() => {
    setIsOpen(false)
    setActiveIndex(-1)
    onClose?.()
  }, [onClose])

  const open = useCallback(
    (index = -1) => {
      setIsOpen(true)
      setActiveIndex(index)
    },
    [],
  )

  useEffect(() => {
    if (!isOpen || !containerRef) return
    function onPointerDown(event: PointerEvent) {
      const container = containerRef?.current
      if (container && !container.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [close, containerRef, isOpen])

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      const result = resolveComboboxKey({
        key: event.key,
        isComposing:
          composingRef.current || event.nativeEvent.isComposing === true,
        keyCode: event.nativeEvent.keyCode,
        isOpen,
        activeIndex,
        optionCount,
      })
      if (!result.handled) return
      if (result.preventDefault) event.preventDefault()
      if (result.stopPropagation) event.stopPropagation()
      setIsOpen(result.isOpen)
      setActiveIndex(result.activeIndex)
      if (result.selectIndex !== null) onSelect(result.selectIndex)
    },
    [activeIndex, isOpen, onSelect, optionCount],
  )

  return {
    isOpen,
    activeIndex,
    open,
    close,
    setIsOpen,
    setActiveIndex,
    handleKeyDown,
    compositionHandlers: {
      onCompositionStart: () => {
        composingRef.current = true
      },
      onCompositionEnd: () => {
        composingRef.current = false
      },
    },
  }
}
