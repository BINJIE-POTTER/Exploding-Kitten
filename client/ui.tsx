import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'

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

export function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="divider">
      <i />
      {children}
      <i />
    </div>
  )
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
  useEffect(() => {
    const dialog = ref.current!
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
      <div className="paper">
        <header className="modal-head">
          <IconButton label="关闭" onClick={onClose}>
            <X />
          </IconButton>
          <h2>{title}</h2>
          <div>{accessory}</div>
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
