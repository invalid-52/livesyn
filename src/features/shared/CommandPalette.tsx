import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { DialogBackdrop } from './DialogBackdrop'

export interface CommandItem {
  id: string
  label: string
  category: string
  shortcut?: string
  action: () => void
}

interface CommandPaletteProps {
  open: boolean
  commands: CommandItem[]
  onClose: () => void
}

export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const listRef = useRef<HTMLUListElement | null>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
    }
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands.slice(0, 14)
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
    )
  }, [commands, query])

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, query])

  if (!open) return null

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && filtered.length) {
      e.preventDefault()
      setActiveIndex((i) => Math.min(filtered.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault()
      filtered[activeIndex].action()
      onClose()
    }
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="ls-command-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="ls-command-search">
          <Search size={16} />
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls="ls-command-options"
            aria-activedescendant={filtered[activeIndex] ? `ls-command-${activeIndex}` : undefined}
            type="text"
            placeholder="Search commands, documents, or headings..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
            aria-label="Command search"
          />
          <kbd className="ls-kbd">Esc</kbd>
        </div>
        <ul
          ref={listRef}
          id="ls-command-options"
          className="ls-command-list"
          role="listbox"
          aria-label="Matching commands"
        >
          {filtered.length === 0 ? (
            <li
              role="option"
              aria-selected="false"
              aria-disabled="true"
              className="ls-command-empty"
            >
              No matching commands.
            </li>
          ) : (
            filtered.map((cmd, idx) => (
              <li key={cmd.id} role="presentation">
                <button
                  id={`ls-command-${idx}`}
                  tabIndex={-1}
                  type="button"
                  role="option"
                  aria-selected={idx === activeIndex}
                  className={`ls-command-item ${idx === activeIndex ? 'active' : ''}`}
                  onClick={() => {
                    cmd.action()
                    onClose()
                  }}
                >
                  <span>
                    <span className="ls-badge" style={{ marginRight: 8 }}>
                      {cmd.category}
                    </span>
                    {cmd.label}
                  </span>
                  {cmd.shortcut && <kbd className="ls-kbd">{cmd.shortcut}</kbd>}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </DialogBackdrop>
  )
}
