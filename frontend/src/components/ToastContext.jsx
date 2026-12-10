import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import Icon from './Icon'

const ToastContext = createContext(null)
const DEFAULT_DURATION = 4200

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timers = useRef(new Map())

  const dismiss = useCallback((id) => {
    const timer = timers.current.get(id)
    if (timer) window.clearTimeout(timer)
    timers.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const toast = useCallback((message, type = 'success') => {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
    setToasts((current) => [...current.slice(-2), { id, message, type }])
    timers.current.set(id, window.setTimeout(() => dismiss(id), DEFAULT_DURATION))
    return id
  }, [dismiss])

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), [])

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-viewport" aria-label="Notifications">
        {toasts.map((entry) => (
          <div className={`app-toast app-toast-${entry.type}`} key={entry.id} role={entry.type === 'error' ? 'alert' : 'status'}>
            <span className="toast-symbol"><Icon name={entry.type === 'error' ? 'alert' : entry.type === 'info' ? 'bell' : 'check'} size={16} /></span>
            <span className="toast-message">{entry.message}</span>
            <button className="toast-dismiss" type="button" onClick={() => dismiss(entry.id)} aria-label="Dismiss notification"><Icon name="close" size={15} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const toast = useContext(ToastContext)
  if (!toast) throw new Error('useToast must be used inside ToastProvider')
  return toast
}
