import { useEffect, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { skipMotion } from './motionPreference'

export function IconButton({
  label,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={'icon-button ' + className}
      {...rest}
    >
      {children}
    </button>
  )
}

export function Action({
  tone = 'gold',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'gold' | 'ink' | 'rust' }) {
  return (
    <button className={'action ' + tone + ' ' + className} {...rest}>
      <span>{children}</span>
    </button>
  )
}

const fades = new WeakMap<HTMLDialogElement, Animation>()

// Release focus and the native backdrop on the click. Only an inert paper
// surface stays for the exit, frozen at its current stage of unfolding.
export function dismissModal(root: HTMLElement | null, close: () => void) {
  const dialog = root?.querySelector<HTMLDialogElement>('dialog.modal[open]')
  if (!dialog || skipMotion()) {
    close()
    return
  }
  dialog.dataset.closing = 'true'
  dialog.close()
  dialog.inert = true
  const previous = fades.get(dialog)
  const exit =
    previous ??
    dialog.animate(
      [
        { opacity: 1, transform: 'translateY(0)' },
        { opacity: 0, transform: 'translateY(6px)' },
      ],
      { duration: 145, easing: 'cubic-bezier(.42,0,.75,.65)', fill: 'forwards' },
    )
  if (previous) previous.reverse()
  fades.set(dialog, exit)
  exit.onfinish = exit.oncancel = () => {
    if (dialog.dataset.closing && dialog.isConnected) close()
  }
}

export function reopenModal(root: HTMLElement | null) {
  const dialog = root?.querySelector<HTMLDialogElement>('dialog.modal[data-closing]')
  if (!dialog) return
  const exit = fades.get(dialog)
  if (exit) {
    exit.onfinish = exit.oncancel = null
    exit.reverse()
  }
  dialog.inert = false
  delete dialog.dataset.closing
  dialog.showModal()
  // WebKit may leave focus outside a dialog that was reopened mid-fade.
  if (!dialog.contains(document.activeElement))
    (dialog.querySelector<HTMLInputElement>('[data-initial-focus]') ?? dialog).focus({
      preventScroll: true,
    })
}

export function Modal({
  title,
  children,
  onClose,
  accessory,
  variant = '',
}: {
  title: string
  children: ReactNode
  onClose: () => void
  accessory?: ReactNode
  variant?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    const first = dialog.querySelector<HTMLInputElement>('[data-initial-focus]') ?? dialog
    first.autofocus = true
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={'modal ' + variant}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="paper-skin" aria-hidden="true" />
      <div className="paper parchment">
        <header className="modal-head">
          <div>{accessory}</div>
          <h2>{title}</h2>
          <IconButton label="关闭" className="paper-close" onClick={onClose}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
              <path d="M2 2l3 1 6.6 6.9 2.6 2.1-.4.5 7.1 7.9.3 1.8-4-3.1L9 10.6 4.6 6 5 6.9Z" />
              <path d="M21.8 1.6l-1 3.1-5 5.1.7-.1-8.2 8.1-5.4 4.1.8-2.3L14 9.3 17.4 5l.2.6Z" />
            </svg>
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Notice({ message, clear }: { message: string; clear: () => void }) {
  useEffect(() => {
    const id = setTimeout(clear, 3400)
    return () => clearTimeout(id)
  }, [message, clear])
  return (
    <div className="notice" role="status" onClick={clear}>
      {message}
    </div>
  )
}
