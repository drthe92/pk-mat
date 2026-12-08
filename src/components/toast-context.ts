import { createContext, useContext } from 'react'

export type ToastTone = 'info' | 'success' | 'error'

export interface ToastApi {
  showToast(message: string, tone?: ToastTone): void
}

export const ToastContext = createContext<ToastApi | null>(null)

export function useToast(): ToastApi {
  const value = useContext(ToastContext)
  if (!value) {
    throw new Error('useToast phải dùng bên trong <ToastProvider>.')
  }
  return value
}
