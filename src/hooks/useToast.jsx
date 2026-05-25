import { createContext, useContext, useState, useCallback } from 'react'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const toast = useCallback((message, type = 'info') => {
    const id = Date.now()
    setToasts(prev => [...prev, { id, message, type }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3200)
  }, [])

  const icons = { info: 'info', success: 'check_circle', error: 'error', warning: 'warning' }
  const colors = { info: 'text-accent', success: 'text-success', error: 'text-danger', warning: 'text-gold' }

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast-item ${t.type} flex items-center gap-3`}>
            <span className={`material-symbols-rounded icon-sm ${colors[t.type] || 'text-accent'}`}>
              {icons[t.type] || 'info'}
            </span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}
