import React, { useState } from 'react'
import { X, Download, Copy, Printer, FileText, Trash2 } from 'lucide-react'
import type { DocumentThemeConfig } from '../../shared/types'
import {
  buildStandaloneHtml,
  downloadBlob,
  ensureExtension,
  exportAsDocx,
} from '../export/exportEngine'
import { markdownToPlainText } from '../transform/precisionTransform'
import { DialogBackdrop } from './DialogBackdrop'

export function ExportModal({
  open,
  title,
  markdown,
  sanitizedHtml,
  theme,
  allowRemoteImages,
  onClose,
  onNotify,
}: {
  open: boolean
  title: string
  markdown: string
  sanitizedHtml: string
  theme: DocumentThemeConfig
  allowRemoteImages: boolean
  onClose: () => void
  onNotify: (msg: string) => void
}) {
  const [busy, setBusy] = useState(false)
  if (!open) return null

  const copyText = async (content: string, label: string) => {
    try {
      await navigator.clipboard.writeText(content)
      onNotify(`Copied ${label} to clipboard`)
    } catch {
      onNotify(`Clipboard write failed — browser blocked access`)
    }
  }

  const handleMd = () => {
    downloadBlob(
      new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
      ensureExtension(title, 'md')
    )
    onNotify('Downloaded Markdown (.md)')
  }

  const handleTxt = () => {
    const txt = markdownToPlainText(markdown)
    downloadBlob(
      new Blob([txt], { type: 'text/plain;charset=utf-8' }),
      ensureExtension(title, 'txt')
    )
    onNotify('Downloaded Plain Text (.txt)')
  }

  const handleHtml = () => {
    try {
      const standalone = buildStandaloneHtml(title, markdown, theme, allowRemoteImages)
      downloadBlob(
        new Blob([standalone], { type: 'text/html;charset=utf-8' }),
        ensureExtension(title, 'html')
      )
      onNotify('Downloaded standalone HTML (.html)')
    } catch {
      onNotify('HTML export failed. Download the Markdown source instead.')
    }
  }

  const handleDocx = async () => {
    setBusy(true)
    try {
      const blob = await exportAsDocx(title, markdown)
      downloadBlob(blob, ensureExtension(title, 'docx'))
      onNotify('Downloaded Word document (.docx)')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'DOCX export failed')
    } finally {
      setBusy(false)
    }
  }

  const handlePrintPdf = () => {
    onClose()
    setTimeout(() => window.print(), 120)
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="ls-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Export document"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ls-modal-header">
          <h2>Universal Export Engine</h2>
          <button
            type="button"
            className="ls-icon-btn"
            onClick={onClose}
            aria-label="Close export modal"
          >
            <X size={16} />
          </button>
        </div>

        <p className="ls-help-text">
          Target: <strong>{title}</strong> · Theme: <strong>{theme.name}</strong> ({theme.pageSize}
          ). All exports run locally in your browser.
        </p>

        <div className="ls-export-grid">
          <button type="button" className="ls-export-card" onClick={handleMd}>
            <Download size={18} />
            <strong>Markdown (.md)</strong>
            <span>Raw source with UTF-8 encoding</span>
          </button>

          <button type="button" className="ls-export-card" onClick={handleHtml}>
            <Download size={18} />
            <strong>Standalone HTML (.html)</strong>
            <span>Sanitized HTML + embedded StyleForge CSS</span>
          </button>

          <button type="button" className="ls-export-card" onClick={handlePrintPdf}>
            <Printer size={18} />
            <strong>Print / Save PDF</strong>
            <span>Uses {theme.pageSize} print stylesheet</span>
          </button>

          <button type="button" className="ls-export-card" onClick={handleDocx} disabled={busy}>
            <FileText size={18} />
            <strong>{busy ? 'Generating DOCX…' : 'Word (.docx)'}</strong>
            <span>Headings, lists, tables, code &amp; links</span>
          </button>

          <button type="button" className="ls-export-card" onClick={handleTxt}>
            <Download size={18} />
            <strong>Plain Text (.txt)</strong>
            <span>Stripped readable prose</span>
          </button>

          <button
            type="button"
            className="ls-export-card"
            onClick={() => copyText(sanitizedHtml, 'sanitized HTML')}
          >
            <Copy size={18} />
            <strong>Copy Sanitized HTML</strong>
            <span>Paste into CMS or email editors</span>
          </button>
        </div>

        <div className="ls-inline-row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
          <button
            type="button"
            className="ls-btn-secondary ls-btn-sm"
            onClick={() => copyText(markdown, 'Markdown source')}
          >
            <Copy size={13} /> Copy Markdown Source
          </button>
          <span className="ls-help-text">
            Note: DOCX exports Mermaid/KaTeX blocks as source text.
          </span>
        </div>
      </div>
    </DialogBackdrop>
  )
}

export function TableBuilderModal({
  open,
  onClose,
  onInsert,
}: {
  open: boolean
  onClose: () => void
  onInsert: (mdTable: string) => void
}) {
  const [cols, setCols] = useState(3)
  const [rows, setRows] = useState(3)
  if (!open) return null

  const handleInsert = () => {
    const header = `| ${Array.from({ length: cols }, (_, i) => `Column ${i + 1}`).join(' | ')} |`
    const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`
    const body = Array.from(
      { length: rows },
      () => `| ${Array.from({ length: cols }, () => 'Cell').join(' | ')} |`
    ).join('\n')
    onInsert(`\n${header}\n${sep}\n${body}\n`)
    onClose()
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="ls-modal ls-modal-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Insert table"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ls-modal-header">
          <h2>Table Builder</h2>
          <button type="button" className="ls-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="ls-field-grid">
          <div className="ls-field">
            <label htmlFor="tb-cols">Columns</label>
            <input
              id="tb-cols"
              type="number"
              min={1}
              max={10}
              value={cols}
              onChange={(e) => setCols(Math.max(1, Math.min(10, Number(e.target.value))))}
            />
          </div>
          <div className="ls-field">
            <label htmlFor="tb-rows">Rows</label>
            <input
              id="tb-rows"
              type="number"
              min={1}
              max={20}
              value={rows}
              onChange={(e) => setRows(Math.max(1, Math.min(20, Number(e.target.value))))}
            />
          </div>
        </div>
        <div className="ls-inline-row" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
          <button type="button" className="ls-btn-ghost ls-btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="ls-btn-primary ls-btn-sm" onClick={handleInsert}>
            Insert Table
          </button>
        </div>
      </div>
    </DialogBackdrop>
  )
}

export function LinkEditorModal({
  open,
  initialText,
  onClose,
  onInsert,
}: {
  open: boolean
  initialText: string
  onClose: () => void
  onInsert: (mdLink: string) => void
}) {
  const [label, setLabel] = useState(initialText || 'Link text')
  const [url, setUrl] = useState('https://')
  const [error, setError] = useState(false)
  if (!open) return null

  const handleInsert = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanUrl = url.trim()
    if (
      !/^(?:https?:\/\/[^/]|mailto:|#|\/(?!\/))\S+/i.test(cleanUrl) ||
      /[\s<>\\]/.test(cleanUrl)
    ) {
      setError(true)
      return
    }
    const text = (label.trim() || 'Link').replace(/[\\[\]]/g, '\\$&').replace(/\s+/g, ' ')
    onInsert(`[${text}](${cleanUrl.replaceAll('(', '%28').replaceAll(')', '%29')})`)
    onClose()
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="ls-modal ls-modal-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Insert link"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ls-modal-header">
          <h2>Insert Link</h2>
          <button type="button" className="ls-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleInsert} className="ls-panel-stack">
          <div className="ls-field">
            <label htmlFor="le-label">Label</label>
            <input
              id="le-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="ls-field">
            <label htmlFor="le-url">URL (https://, mailto:, or #anchor)</label>
            <input
              id="le-url"
              type="text"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value)
                setError(false)
              }}
              required
              aria-invalid={error}
            />
            {error && (
              <span role="alert" className="ls-error-text">
                Enter a complete URL, email link or anchor without spaces.
              </span>
            )}
          </div>
          <div className="ls-inline-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="ls-btn-ghost ls-btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="ls-btn-primary ls-btn-sm">
              Insert Link
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  )
}

export function HelpShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null
  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="ls-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Shortcuts and Markdown syntax"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ls-modal-header">
          <h2>Shortcuts &amp; Markdown Guide</h2>
          <button type="button" className="ls-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="ls-help-columns">
          <div>
            <h3 className="ls-section-title">Keyboard Shortcuts</h3>
            <ul className="ls-shortcut-list">
              <li>
                <span>Command Palette</span>
                <kbd className="ls-kbd">Ctrl/Cmd + K</kbd>
              </li>
              <li>
                <span>Save Snapshot</span>
                <kbd className="ls-kbd">Ctrl/Cmd + S</kbd>
              </li>
              <li>
                <span>Find &amp; Replace</span>
                <kbd className="ls-kbd">Ctrl/Cmd + F</kbd>
              </li>
              <li>
                <span>Undo / Redo</span>
                <kbd className="ls-kbd">Ctrl/Cmd + Z / Y</kbd>
              </li>
              <li>
                <span>Slash Commands</span>
                <kbd className="ls-kbd">/</kbd>
              </li>
            </ul>
          </div>
          <div>
            <h3 className="ls-section-title">Markdown Extensions</h3>
            <ul className="ls-shortcut-list">
              <li>
                <span>Highlight</span>
                <code>==important==</code>
              </li>
              <li>
                <span>Task list</span>
                <code>- [x] Done</code>
              </li>
              <li>
                <span>Inline math</span>
                <code>$E = mc^2$</code>
              </li>
              <li>
                <span>Mermaid</span>
                <code>```mermaid</code>
              </li>
              <li>
                <span>Chart JSON</span>
                <code>```chart</code>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </DialogBackdrop>
  )
}

export function PrivacyModal({
  open,
  onClose,
  onClearAllData,
}: {
  open: boolean
  onClose: () => void
  onClearAllData: () => Promise<void>
}) {
  const [confirmClear, setConfirmClear] = useState(false)
  const [error, setError] = useState(false)
  if (!open) return null
  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="ls-modal ls-modal-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Privacy and local storage"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ls-modal-header">
          <h2>Privacy &amp; Local-First Storage</h2>
          <button type="button" className="ls-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="ls-panel-stack">
          <p className="ls-help-text">
            LiveSyn stores your documents, StyleForge themes, and TimeLens snapshots locally in your
            browser&apos;s IndexedDB. Data is specific to this device/browser and is not encrypted
            by default.
          </p>
          <p className="ls-help-text">
            Remote images are blocked by default. When you confirm an AI request, LiveSyn sends the
            selected text or document, your instructions and matching protected glossary terms to
            Groq.
          </p>
          {error && (
            <p role="alert" className="ls-error-text">
              Could not clear this browser’s local data.
            </p>
          )}
          {!confirmClear ? (
            <button
              type="button"
              className="ls-btn-danger ls-btn-sm"
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 size={14} /> Clear All Local Data
            </button>
          ) : (
            <div className="ls-error-banner">
              <span>Delete all local documents and history?</span>
              <button
                type="button"
                className="ls-btn-danger ls-btn-xs"
                onClick={async () => {
                  try {
                    await onClearAllData()
                    onClose()
                  } catch {
                    setError(true)
                    setConfirmClear(false)
                  }
                }}
              >
                Confirm Delete
              </button>
            </div>
          )}
        </div>
      </div>
    </DialogBackdrop>
  )
}
