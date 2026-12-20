import React, { useEffect, useRef, useState } from 'react'
import type { DocumentThemeConfig } from '../../shared/types'
import { renderVisualEnhancements } from '../visualizations/visualRenderer'
import { downloadBlob, ensureExtension, exportSvgElementAsPng } from '../export/exportEngine'

interface DocumentPreviewProps {
  html: string
  theme: DocumentThemeConfig
  docTitle: string
  syncLine?: number | null
  scrollSyncEnabled?: boolean
  onNotify?: (msg: string) => void
}

export function DocumentPreview({
  html,
  theme,
  docTitle,
  syncLine,
  scrollSyncEnabled = true,
  onNotify,
}: DocumentPreviewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const articleRef = useRef<HTMLElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    const bodyEl = bodyRef.current
    const articleEl = articleRef.current
    if (!bodyEl || !articleEl) return
    bodyEl.innerHTML = html
    const controller = new AbortController()

    const timer = window.setTimeout(() => {
      void renderVisualEnhancements(bodyEl, theme.accentColor, controller.signal)
    }, 40)

    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [html, theme.accentColor])

  useEffect(() => {
    if (!scrollSyncEnabled || !syncLine || !scrollRef.current || !articleRef.current) return
    const nodes = Array.from(articleRef.current.querySelectorAll<HTMLElement>('[data-source-line]'))
    if (nodes.length === 0) return

    let target: HTMLElement | null = null
    for (const node of nodes) {
      const line = Number(node.dataset.sourceLine || 0)
      if (line <= syncLine) target = node
      else break
    }
    const scrollEl = scrollRef.current
    scrollEl.scrollTop =
      target && syncLine > 1
        ? scrollEl.scrollTop +
          target.getBoundingClientRect().top -
          scrollEl.getBoundingClientRect().top
        : 0
  }, [syncLine, scrollSyncEnabled])

  const handleArticleClick = async (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement
    const btn = target.closest<HTMLButtonElement>('[data-diagram-export]')
    if (!btn) return
    const frame = btn.closest('.ls-mermaid-host, .ls-chart-host')
    const svg = frame?.querySelector('svg')
    if (!svg) return
    const format = btn.dataset.diagramExport
    try {
      if (format === 'svg') {
        const xml = new XMLSerializer().serializeToString(svg)
        downloadBlob(
          new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }),
          ensureExtension(`${docTitle}-diagram`, 'svg')
        )
        onNotify?.('Exported diagram SVG')
      } else if (format === 'png') {
        await exportSvgElementAsPng(svg, `${docTitle}-diagram`)
        onNotify?.('Exported diagram PNG')
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Diagram export failed')
    }
  }

  const fontStack =
    theme.fontFamily === 'serif'
      ? '"Fraunces", Georgia, serif'
      : theme.fontFamily === 'mono'
        ? '"DM Mono", ui-monospace, SFMono-Regular, Menlo, monospace'
        : '"DM Sans", system-ui, -apple-system, sans-serif'

  const isDarkDoc = theme.dark || theme.id === 'dark-folio' || theme.id === 'midnight'

  const styleVars = {
    '--doc-font': fontStack,
    '--doc-size': `${Math.round(theme.fontSizePx * zoom)}px`,
    '--doc-lh': String(theme.lineHeight),
    '--doc-width': `${theme.maxWidthPx}px`,
    '--doc-margin': `${theme.pageMarginPx}px`,
    '--doc-heading-scale': String(theme.headingScale),
    '--doc-accent': theme.accentColor,
    '--doc-bg': isDarkDoc ? '#222820' : '#FFFCF6',
    '--doc-surface': isDarkDoc ? '#2A3128' : '#F6F2E9',
    '--doc-ink': isDarkDoc ? '#F6F2E9' : '#252820',
    '--doc-muted': isDarkDoc ? '#BDC2B2' : '#686C60',
    '--doc-border': isDarkDoc ? '#455044' : '#DCD5C7',
    '--doc-quote-bg': isDarkDoc ? 'rgba(167, 182, 160, 0.12)' : '#E9EEE6',
    '--doc-quote-ink': isDarkDoc ? '#A7B6A0' : '#344A39',
  } as React.CSSProperties

  return (
    <div className="ls-preview-wrap">
      <div className="ls-pane-head">
        <strong>Live preview</strong>
        <div className="ls-inline-row">
          <span>
            {theme.name} · {theme.pageSize}
          </span>
          <select
            aria-label="Preview zoom"
            className="ls-zoom-select"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          >
            <option value={0.9}>90%</option>
            <option value={1}>100%</option>
            <option value={1.15}>115%</option>
          </select>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="ls-preview-scroll"
        role="region"
        tabIndex={0}
        aria-label="Document live preview"
      >
        <div className="ls-preview-stage" style={styleVars}>
          <article
            ref={articleRef}
            className={`ls-paper ls-link-${theme.linkStyle} ls-code-${theme.codeTheme} ls-quote-${theme.blockquoteStyle} ${
              theme.showPageBreaks ? 'ls-page-breaks' : ''
            }`}
            onClick={handleArticleClick}
          >
            <div className="ls-paper-kicker">
              <span>A LIVESYN DOCUMENT</span>
              <span>
                {theme.name.toUpperCase()} · {theme.pageSize}
              </span>
            </div>
            {html.trim() ? (
              <div ref={bodyRef} className="ls-paper-body" />
            ) : (
              <div className="ls-paper-empty">
                Blank sheet — start writing Markdown on the left to compose your document.
              </div>
            )}
            <div className="ls-doc-bottom">
              <span>Local workspace</span>
              <span>01</span>
            </div>
          </article>
        </div>
      </div>
    </div>
  )
}
