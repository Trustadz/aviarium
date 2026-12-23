import { useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

export interface PlatformModalProps {
  open: boolean
  labelledBy: string
  onClose: () => void
  children: ReactNode
  /** Optional focus target inside the dialog; the dialog itself is the fallback. */
  initialFocusRef?: RefObject<HTMLElement | null>
  className?: string
  style?: CSSProperties
}

/**
 * Aviarium's shared modal surface. It uses a native modal dialog so the browser
 * supplies the full-viewport top-layer backdrop, background inertness and focus
 * containment. Escape is handled as a cancel request; the owning platform
 * surface decides how to close and where focus should return.
 */
export function PlatformModal({
  open, labelledBy, onClose, children, initialFocusRef, className, style,
}: PlatformModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const targetRef = initialFocusRef ?? dialogRef

  useLayoutEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    const frame = requestAnimationFrame(() => targetRef.current?.focus())
    const cancel = (event: Event) => {
      event.preventDefault()
      onCloseRef.current()
    }
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const focusable = [...dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter(element => element.getClientRects().length > 0 && !element.closest('[inert]'))
      if (!focusable.length) {
        event.preventDefault()
        targetRef.current?.focus()
        return
      }
      const first = focusable[0]!
      const last = focusable.at(-1)!
      const active = document.activeElement
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }
    dialog.addEventListener('cancel', cancel)
    dialog.addEventListener('keydown', trapTab)
    return () => {
      cancelAnimationFrame(frame)
      dialog.removeEventListener('cancel', cancel)
      dialog.removeEventListener('keydown', trapTab)
      if (dialog.open) dialog.close()
    }
  }, [open, targetRef])

  if (!open || typeof document === 'undefined') return null
  return createPortal(<dialog ref={dialogRef} className={'platform-modal' + (className ? ' ' + className : '')}
    aria-modal="true" aria-labelledby={labelledBy} style={style}>{children}</dialog>, document.body)
}
