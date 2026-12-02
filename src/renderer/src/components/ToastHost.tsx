import { Icon } from './Icon'

export type ToastTone = 'info' | 'success' | 'warning' | 'error'

export interface ToastMessage {
  id: number
  tone: ToastTone
  message: string
}

interface ToastHostProps {
  toasts: ToastMessage[]
  onDismiss: (id: number) => void
}

const ICONS = {
  info: 'info',
  success: 'check',
  warning: 'alert',
  error: 'alert'
} as const

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  return (
    <div className="toast-host" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast--${toast.tone}`}>
          <span className="toast__icon">
            <Icon name={ICONS[toast.tone]} size={14} />
          </span>
          <span className="toast__message">{toast.message}</span>
          <button
            type="button"
            className="toast__close"
            aria-label="Dismiss notification"
            onClick={() => onDismiss(toast.id)}
          >
            <Icon name="close" size={11} />
          </button>
        </div>
      ))}
    </div>
  )
}
