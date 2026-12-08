/**
 * Combobox generic theo WAI-ARIA (role combobox/listbox/option).
 * Không tự lọc dữ liệu — nhận `options` đã xếp hạng từ caller.
 */

import { useId, useRef, type ReactNode } from 'react'
import { useCombobox } from './useCombobox'

export interface ComboboxProps<T> {
  value: string
  onValueChange: (value: string) => void
  options: readonly T[]
  onSelect: (option: T, index: number) => void
  getOptionId: (option: T, index: number) => string
  getOptionLabel: (option: T) => string
  renderOption?: (option: T, index: number) => ReactNode
  ariaLabel: string
  placeholder?: string
  maxLength?: number
  className?: string
  inputId?: string
  inputRef?: React.RefObject<HTMLInputElement | null>
  openOnFocus?: boolean
  emptyText?: string
}

export function Combobox<T>({
  value,
  onValueChange,
  options,
  onSelect,
  getOptionId,
  getOptionLabel,
  renderOption,
  ariaLabel,
  placeholder,
  maxLength = 150,
  className = '',
  inputId,
  inputRef,
  openOnFocus = false,
  emptyText = 'Không có kết quả khớp.',
}: ComboboxProps<T>) {
  const fallbackId = useId()
  const baseId = inputId ?? `combobox-${fallbackId}`
  const containerRef = useRef<HTMLDivElement>(null)
  const listboxId = `${baseId}-listbox`

  const {
    isOpen,
    activeIndex,
    open,
    close,
    setActiveIndex,
    handleKeyDown,
    compositionHandlers,
  } = useCombobox({
    optionCount: options.length,
    onSelect: (index) => {
      const option = options[index]
      if (option === undefined) return
      onSelect(option, index)
      close()
    },
    onClose: undefined,
    containerRef,
  })

  const activeOption =
    activeIndex >= 0 && activeIndex < options.length
      ? options[activeIndex]
      : undefined
  const activeDescendant =
    activeOption !== undefined
      ? getOptionId(activeOption, activeIndex)
      : undefined

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <input
        ref={inputRef}
        id={baseId}
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={activeDescendant}
        data-combobox-open={isOpen ? 'true' : undefined}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(event) => {
          onValueChange(event.target.value)
          if (event.target.value.trim().length >= 1) open()
          else close()
        }}
        onFocus={() => {
          if (openOnFocus && options.length > 0) open()
        }}
        onKeyDown={handleKeyDown}
        {...compositionHandlers}
        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
      />

      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl"
        >
          {options.length === 0 && (
            <li className="px-2 py-2 text-xs text-slate-500">{emptyText}</li>
          )}
          {options.map((option, index) => (
            <li
              key={getOptionId(option, index)}
              id={getOptionId(option, index)}
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onSelect(option, index)
                close()
              }}
              onMouseEnter={() => setActiveIndex(index)}
              className={[
                'cursor-pointer rounded-lg px-2 py-1.5 text-sm',
                index === activeIndex
                  ? 'bg-teal-50 text-teal-900'
                  : 'text-slate-700 hover:bg-slate-50',
              ].join(' ')}
            >
              {renderOption
                ? renderOption(option, index)
                : getOptionLabel(option)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
