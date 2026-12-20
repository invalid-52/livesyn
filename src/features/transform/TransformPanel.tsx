import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { FolderArchive, Check, Shield } from 'lucide-react'
import type { DocumentThemeConfig, GlossaryTerm } from '../../shared/types'
import {
  applyMatchesReplacement,
  type FindOptions,
  type SearchResult,
  htmlToMarkdownLossy,
  transformInlineText,
  type InlineTransformKind,
} from './precisionTransform'
import { bulkConvertFilesToZip, downloadBlob } from '../export/exportEngine'

// An untrusted expression can block inside RegExp.exec. Isolate the search so
// even a single slow match can be cancelled without freezing the editor.
function useSearch(markdown: string, options: FindOptions): SearchResult {
  const request = useMemo(() => ({ markdown, options }), [markdown, options])
  const [result, setResult] = useState<{ request: typeof request; result: SearchResult }>()
  useEffect(() => {
    if (!request.options.query) return
    let worker: Worker | undefined
    let timeout: number | undefined
    const finish = (result: SearchResult) => {
      window.clearTimeout(timeout)
      worker?.terminate()
      setResult({ request, result })
    }
    const failed = () =>
      finish({ matches: [], error: 'The search worker was unavailable. Reload to retry.' })
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = (event: MessageEvent<SearchResult>) => finish(event.data)
        worker.onerror = failed
        timeout = window.setTimeout(
          () => finish({ matches: [], error: 'Search timed out. Try a simpler pattern.' }),
          1500
        )
        worker.postMessage(request)
      } catch {
        failed()
      }
    }, 120)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(timeout)
      worker?.terminate()
    }
  }, [request])
  return result?.request === request ? result.result : { matches: [] }
}

interface TransformPanelProps {
  markdown: string
  selectedText: string
  selectionRange: { from: number; to: number }
  glossary: GlossaryTerm[]
  activeTheme: DocumentThemeConfig
  onApplyDocumentChange: (nextMarkdown: string, label: string) => void
  onReplaceSelection: (from: number, to: number, nextText: string) => void
  onUpdateGlossary: (next: GlossaryTerm[]) => void
  onNotify: (msg: string) => void
}

export function TransformPanel({
  markdown,
  selectedText,
  selectionRange,
  glossary,
  activeTheme,
  onApplyDocumentChange,
  onReplaceSelection,
  onUpdateGlossary,
  onNotify,
}: TransformPanelProps) {
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [isRegex, setIsRegex] = useState(false)
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)

  const [newTerm, setNewTerm] = useState('')
  const [newPreferred, setNewPreferred] = useState('')
  const [newProtected, setNewProtected] = useState(true)
  const [htmlPaste, setHtmlPaste] = useState('')

  const zipInputRef = useRef<HTMLInputElement | null>(null)

  const options = useMemo(
    () => ({
      query,
      isRegex,
      caseSensitive,
      wholeWord,
      protectedTerms: glossary,
    }),
    [query, isRegex, caseSensitive, wholeWord, glossary]
  )
  const searchResult = useSearch(markdown, options)

  const handleInlineAction = (kind: InlineTransformKind) => {
    if (!selectedText) {
      onNotify('Select text in the editor first.')
      return
    }
    const transformed = transformInlineText(selectedText, kind)
    onReplaceSelection(selectionRange.from, selectionRange.to, transformed)
    onNotify(`Applied ${kind.replace('_', ' ')}`)
  }

  const handleApplyAll = () => {
    if (searchResult.matches.length === 0) return
    if (searchResult.matches.length * replacement.length > 2 * 1024 * 1024) {
      onNotify('Replacement would insert more than 2 MB. Use a shorter replacement.')
      return
    }
    const next = applyMatchesReplacement(markdown, searchResult.matches, replacement)
    onApplyDocumentChange(next, `Replaced ${searchResult.matches.length} matches`)
  }

  const handleApplySingle = (idx: number) => {
    const m = searchResult.matches[idx]
    if (!m) return
    const next = applyMatchesReplacement(markdown, [m], replacement)
    onApplyDocumentChange(next, `Replaced match on line ${m.line}`)
  }

  const handleAddGlossary = () => {
    if (!newTerm.trim()) return
    const item: GlossaryTerm = {
      id: `term-${Date.now()}`,
      term: newTerm.trim(),
      preferred: newPreferred.trim() || newTerm.trim(),
      protected: newProtected,
      caseSensitive: false,
    }
    onUpdateGlossary([...glossary, item])
    setNewTerm('')
    setNewPreferred('')
    onNotify(`Added glossary term "${item.term}"`)
  }

  const handleImportHtml = () => {
    if (!htmlPaste.trim()) return
    const md = htmlToMarkdownLossy(htmlPaste)
    if (!md) {
      onNotify('No readable content found in this HTML.')
      return
    }
    onApplyDocumentChange(md, 'Converted HTML to Markdown (lossy)')
    setHtmlPaste('')
  }

  const handleBulkZip = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return
    try {
      const { blob, processedCount } = await bulkConvertFilesToZip(files, activeTheme)
      downloadBlob(blob, 'livesyn-bulk-export.zip')
      onNotify(`Converted ${processedCount} of ${files.length} file(s) to ZIP`)
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk conversion failed')
    }
  }

  return (
    <div className="ls-panel-stack">
      <section>
        <h3 className="ls-section-title">Selection Actions</h3>
        <p className="ls-help-text">
          {selectedText
            ? `${selectedText.length} chars selected`
            : 'Select words in the editor to transform inline.'}
        </p>
        <div className="ls-chip-grid">
          {(
            [
              ['uppercase', 'UPPER'],
              ['lowercase', 'lower'],
              ['titlecase', 'Title'],
              ['bold', 'Bold'],
              ['italic', 'Italic'],
              ['code', 'Code'],
              ['highlight', 'Highlight'],
              ['normalize_punctuation', 'Punctuation'],
              ['normalize_whitespace', 'Whitespace'],
            ] as Array<[InlineTransformKind, string]>
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              className="ls-chip-btn"
              onClick={() => handleInlineAction(kind)}
              disabled={!selectedText}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <div className="ls-divider" />

      <section>
        <h3 className="ls-section-title">Find &amp; Replace</h3>
        <p className="ls-help-text">Skips code blocks, URLs, math, and protected terms.</p>
        <div className="ls-field">
          <label htmlFor="pt-find">Find</label>
          <input
            id="pt-find"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search term or pattern..."
          />
        </div>
        <div className="ls-field">
          <label htmlFor="pt-replace">Replace with</label>
          <input
            id="pt-replace"
            type="text"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            placeholder="Replacement text..."
          />
        </div>
        <div className="ls-toggle-row">
          <label className="ls-checkbox">
            <input
              type="checkbox"
              checked={wholeWord}
              onChange={(e) => setWholeWord(e.target.checked)}
            />
            <span>Whole word</span>
          </label>
          <label className="ls-checkbox">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
            />
            <span>Case</span>
          </label>
          <label className="ls-checkbox">
            <input
              type="checkbox"
              checked={isRegex}
              onChange={(e) => setIsRegex(e.target.checked)}
            />
            <span>Regex</span>
          </label>
        </div>

        {searchResult.error && <p className="ls-error-text">{searchResult.error}</p>}
        {query && !searchResult.error && (
          <div className="ls-match-summary">
            <span>
              {searchResult.limited ? 'First ' : ''}
              {searchResult.matches.length} match(es)
            </span>
            <button
              type="button"
              className="ls-btn-primary ls-btn-sm"
              disabled={searchResult.matches.length === 0}
              onClick={handleApplyAll}
            >
              <Check size={13} /> {searchResult.limited ? 'Replace first 500' : 'Replace all'}
            </button>
          </div>
        )}

        {searchResult.matches.length > 0 && (
          <ul className="ls-match-list">
            {searchResult.matches.slice(0, 12).map((m, idx) => (
              <li key={`${m.index}-${idx}`} className="ls-match-item">
                <div>
                  <span className="ls-badge">L{m.line}</span>{' '}
                  <code className="ls-diff-del">{m.text}</code> →{' '}
                  <code className="ls-diff-add">{replacement || '∅'}</code>
                </div>
                <button
                  type="button"
                  className="ls-btn-ghost ls-btn-xs"
                  onClick={() => handleApplySingle(idx)}
                >
                  Apply
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="ls-divider" />

      <section>
        <h3 className="ls-section-title">Glossary &amp; Protected Terms</h3>
        <div className="ls-inline-row">
          <input
            type="text"
            placeholder="Term"
            value={newTerm}
            onChange={(e) => setNewTerm(e.target.value)}
            aria-label="Glossary term"
          />
          <input
            type="text"
            placeholder="Preferred"
            value={newPreferred}
            onChange={(e) => setNewPreferred(e.target.value)}
            aria-label="Preferred spelling"
          />
        </div>
        <div className="ls-inline-row" style={{ marginTop: 6 }}>
          <label className="ls-checkbox">
            <input
              type="checkbox"
              checked={newProtected}
              onChange={(e) => setNewProtected(e.target.checked)}
            />
            <span>Protected</span>
          </label>
          <button type="button" className="ls-btn-secondary ls-btn-sm" onClick={handleAddGlossary}>
            Add term
          </button>
        </div>
        {glossary.length > 0 && (
          <ul className="ls-glossary-list">
            {glossary.map((g) => (
              <li key={g.id} className="ls-glossary-item">
                <span>
                  {g.protected && <Shield size={12} style={{ marginRight: 4 }} />}
                  <strong>{g.term}</strong> → {g.preferred}
                </span>
                <button
                  type="button"
                  className="ls-btn-ghost ls-btn-xs"
                  onClick={() => onUpdateGlossary(glossary.filter((x) => x.id !== g.id))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="ls-divider" />

      <section>
        <h3 className="ls-section-title">HTML → Markdown (Lossy)</h3>
        <textarea
          className="ls-mini-textarea"
          rows={3}
          aria-label="HTML to convert to Markdown"
          maxLength={2 * 1024 * 1024}
          placeholder="Paste HTML snippet to convert to Markdown..."
          value={htmlPaste}
          onChange={(e) => setHtmlPaste(e.target.value)}
        />
        <div className="ls-inline-row" style={{ marginTop: 6 }}>
          <button
            type="button"
            className="ls-btn-secondary ls-btn-sm"
            onClick={handleImportHtml}
            disabled={!htmlPaste.trim()}
          >
            Convert HTML
          </button>
          <button
            type="button"
            className="ls-btn-secondary ls-btn-sm"
            onClick={() => zipInputRef.current?.click()}
          >
            <FolderArchive size={14} /> Bulk MD → ZIP
          </button>
          <input
            aria-label="Bulk ZIP files"
            ref={zipInputRef}
            type="file"
            multiple
            accept=".md,.markdown,.txt"
            className="ls-sr-only"
            onChange={handleBulkZip}
          />
        </div>
      </section>
    </div>
  )
}
