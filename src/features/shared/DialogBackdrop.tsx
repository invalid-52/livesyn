import { useLayoutEffect, useRef, type ReactNode } from 'react'

const controls =
  'input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled):not([tabindex="-1"]), a[href]'

export function DialogBackdrop({
  children,
  onClose,
}: {
  children: ReactNode
  onClose: () => void
}) {
  const backdrop = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = backdrop.current
    const previous = document.activeElement
    if (!root) return
    const first =
      root.querySelector<HTMLElement>('input') ?? root.querySelector<HTMLElement>(controls)
    first?.focus()
    return () => {
      if (previous instanceof HTMLElement && root.contains(document.activeElement)) previous.focus()
    }
  }, [])

  return (
    <div
      className="ls-modal-backdrop"
      ref={backdrop}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          onClose()
        } else if (event.key === 'Tab') {
          const nodes = event.currentTarget.querySelectorAll<HTMLElement>(controls)
          const first = nodes[0]
          const last = nodes[nodes.length - 1]
          if (event.target === (event.shiftKey ? first : last)) {
            event.preventDefault()
            ;(event.shiftKey ? last : first)?.focus()
          }
        }
      }}
    >
      {children}
    </div>
  )
}
