import { Marked, Renderer, type TokenizerAndRendererExtension } from 'marked'
import DOMPurify from 'dompurify'
import type {
  DocumentDiagnostic,
  DocumentStats,
  GlossaryTerm,
  HeadingItem,
} from '../../shared/types'

export interface ParseOptions {
  allowRemoteImages?: boolean
  glossary?: GlossaryTerm[]
}

export interface ParsedMarkdownResult {
  html: string
  headings: HeadingItem[]
  stats: DocumentStats
  diagnostics: DocumentDiagnostic[]
}

const SAFE_URL_RE = /^(?:https?:\/\/[^/]|mailto:|tel:|#|\/(?!\/))/i

export function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-') || 'section'
  )
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function isSafeUrl(url: string | null | undefined): boolean {
  return !!url && SAFE_URL_RE.test(url) && !/[\s\\<>]/.test(url)
}

function mathMarkup(tex: string, display: boolean): string {
  const tag = display ? 'div' : 'span'
  const safe = escapeHtml(tex)
  return (
    '<' +
    tag +
    (display ? ' tabindex="0"' : '') +
    ' class="ls-math-' +
    (display ? 'block' : 'inline') +
    '" data-display="' +
    (display ? '1' : '0') +
    '">' +
    safe +
    '</' +
    tag +
    '>'
  )
}

// Tokenize math in Markdown context so code spans, fences and links remain literal.
const mathExtensions: TokenizerAndRendererExtension[] = [
  {
    name: 'mathBlock',
    level: 'block',
    start(src) {
      return src.indexOf('\n$$') + 1 || undefined
    },
    tokenizer(src) {
      const match = src.match(/^\$\$([\s\S]+?)\$\$(?=\s*(?:\n|$))/)
      if (match) return { type: 'mathBlock', raw: match[0], text: match[1].trim() }
    },
    renderer(token) {
      return mathMarkup(token.text, true)
    },
  },
  {
    name: 'mathInline',
    level: 'inline',
    start(src) {
      return src.indexOf('$')
    },
    tokenizer(src) {
      const match = src.match(/^\$([^\s$](?:[^\n$]*[^\s$])?)\$(?!\d)/)
      if (match && !/^\d+(\.\d+)?$/.test(match[1])) {
        return { type: 'mathInline', raw: match[0], text: match[1] }
      }
    },
    renderer(token) {
      return mathMarkup(token.text, false)
    },
  },
]

export function parseMarkdown(source: string, options: ParseOptions = {}): ParsedMarkdownResult {
  const text = typeof source === 'string' ? source : ''
  const headings: HeadingItem[] = []
  const slugCounts = new Map<string, number>()
  const internalAnchors: Array<{ target: string; line: number }> = []
  const missingAltImages: Array<{ src: string; line: number }> = []

  let headingCursor = 0
  const renderer = new Renderer()

  renderer.heading = (headingText, level) => {
    const item = headings[headingCursor]
    headingCursor += 1
    const id = item ? item.id : slugifyHeading(headingText)
    const lineAttr = item ? ` data-source-line="${item.line}"` : ''
    return `<h${level} id="${escapeHtml(id)}"${lineAttr}>${headingText}</h${level}>\n`
  }

  renderer.listitem = (contents, task) => {
    if (!task) return `<li>${contents}</li>\n`
    const label =
      contents
        .replace(/<[^>]*>/g, '')
        .trim()
        .split('\n', 1)[0] || 'Task'
    const labelled = contents.replace('<input ', () => `<input aria-label="${escapeHtml(label)}" `)
    return `<li>${labelled}</li>\n`
  }

  renderer.code = (code, infostring) => {
    const lang = (infostring || '').trim().split(/\s+/)[0].toLowerCase()
    if (lang === 'mermaid') {
      return `<div class="ls-mermaid-host"><pre tabindex="0" class="ls-code-fallback"><code>${escapeHtml(code)}</code></pre></div>\n`
    }
    if (lang === 'chart') {
      return `<div class="ls-chart-host"><pre tabindex="0" class="ls-code-fallback"><code>${escapeHtml(code)}</code></pre></div>\n`
    }
    const langLabel = lang ? `<span class="ls-code-lang">${escapeHtml(lang)}</span>` : ''
    return `<div class="ls-code-block">${langLabel}<pre tabindex="0"><code class="language-${escapeHtml(lang || 'text')}">${escapeHtml(code)}</code></pre></div>\n`
  }

  renderer.html = (html) => {
    // Raw HTML is escaped by default for security
    return `<pre tabindex="0" class="ls-escaped-html"><code>${escapeHtml(html)}</code></pre>\n`
  }

  renderer.link = (href, title, linkText) => {
    if (!isSafeUrl(href)) {
      return `<span class="ls-blocked-link" title="Unsafe URL blocked">${linkText}</span>`
    }
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
    const isExternal = /^https?:\/\//i.test(href)
    const rel = isExternal ? ' rel="noopener noreferrer nofollow" target="_blank"' : ''
    return `<a href="${escapeHtml(href)}"${titleAttr}${rel}>${linkText}</a>`
  }

  renderer.image = (href, title, alt) => {
    if (!alt || !alt.trim()) {
      missingAltImages.push({ src: href || '', line: 0 })
    }
    if (!isSafeUrl(href) || !/^(?:https?:\/\/|\/)/i.test(href)) {
      return `<span class="ls-blocked-image">[Blocked unsafe image URL]</span>`
    }
    const isRemote = /^https?:\/\//i.test(href)
    if (isRemote && !options.allowRemoteImages) {
      return `<span class="ls-remote-image-placeholder" data-src="${escapeHtml(href)}">Remote image blocked by privacy default (${escapeHtml(alt || 'no alt text')}) — enable in Settings</span>`
    }
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
    return `<img src="${escapeHtml(href)}" alt="${escapeHtml(alt || '')}"${titleAttr} loading="lazy" referrerpolicy="no-referrer" />`
  }

  // Inline highlight extension ==text==
  const highlightExtension: TokenizerAndRendererExtension = {
    name: 'highlight',
    level: 'inline' as const,
    start(src: string) {
      return src.indexOf('==')
    },
    tokenizer(src: string) {
      const match = src.match(/^==([^=\n]+)==/)
      if (match) {
        return {
          type: 'highlight',
          raw: match[0],
          text: match[1],
        }
      }
      return undefined
    },
    renderer(token) {
      return `<mark class="ls-highlight">${escapeHtml(token.text)}</mark>`
    },
  }

  const markedInstance = new Marked({
    gfm: true,
    breaks: true,
    renderer,
    extensions: [highlightExtension, ...mathExtensions],
  })

  let sanitizedHtml: string
  try {
    const tokens = markedInstance.lexer(text)
    // Follow the parser's block boundaries, including setext headings and tilde fences.
    let line = 1
    const usedIds = new Set<string>()
    for (const token of tokens) {
      markedInstance.walkTokens([token], (item) => {
        if (item.type === 'heading') {
          const title = item.text.replace(/[*_`~[\]]/g, '').trim()
          const base = slugifyHeading(title)
          let count = slugCounts.get(base) ?? 0
          let id = count ? base + '-' + count : base
          while (usedIds.has(id)) id = base + '-' + ++count
          usedIds.add(id)
          slugCounts.set(base, count + 1)
          headings.push({ id, level: item.depth, text: title, line })
        } else if (item.type === 'link' && item.href.startsWith('#')) {
          internalAnchors.push({ target: item.href.slice(1), line })
        }
      })
      line += token.raw.match(/\n/g)?.length ?? 0
    }
    sanitizedHtml = sanitizeHtml(markedInstance.parser(tokens))
  } catch {
    return {
      html: '<pre tabindex="0">' + escapeHtml(text) + '</pre>',
      headings: [],
      stats: computeDocumentStats(text),
      diagnostics: [
        {
          id: 'parse',
          severity: 'error',
          category: 'structure',
          message: 'This document could not be rendered. Showing the source instead.',
        },
      ],
    }
  }
  const stats = computeDocumentStats(text)
  const diagnostics = computeDiagnostics(
    text,
    headings,
    internalAnchors,
    missingAltImages,
    options.glossary
  )

  return {
    html: sanitizedHtml,
    headings,
    stats,
    diagnostics,
  }
}

export function sanitizeHtml(dirtyHtml: string): string {
  return DOMPurify.sanitize(dirtyHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'style', 'link', 'meta', 'base'],
    FORBID_ATTR: ['style', 'srcset'],
    ADD_ATTR: ['target', 'referrerpolicy'],
    ALLOW_DATA_ATTR: true,
  })
}

export function computeDocumentStats(text: string): DocumentStats {
  const chars = text.length
  const trimmed = text.trim()
  const wordsArray = trimmed ? trimmed.split(/\s+/) : []
  const words = wordsArray.length
  const lines = text === '' ? 0 : text.split('\n').length
  const readingTimeMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 220))

  // Simple Flesch Reading Ease estimate (only meaningful for >= 30 prose words)
  let readabilityScore: number | null = null
  let readabilityLabel = 'Too short'
  if (words >= 30) {
    const sentences = Math.max(1, (trimmed.match(/[.!?]+/g) || []).length)
    const syllables = wordsArray.reduce((acc, w) => acc + countSyllables(w), 0)
    const rawScore = 206.835 - 1.015 * (words / sentences) - 84.6 * (syllables / words)
    readabilityScore = Math.max(0, Math.min(100, Math.round(rawScore)))
    if (readabilityScore >= 70) readabilityLabel = 'Accessible'
    else if (readabilityScore >= 50) readabilityLabel = 'Standard'
    else if (readabilityScore >= 30) readabilityLabel = 'Technical'
    else readabilityLabel = 'Dense'
  }

  return {
    chars,
    words,
    lines,
    readingTimeMinutes,
    readabilityLabel,
    readabilityScore,
  }
}

function countSyllables(word: string): number {
  const cleaned = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!cleaned) return 1
  if (cleaned.length <= 3) return 1
  const groups = cleaned.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').match(/[aeiouy]{1,2}/g)
  return Math.max(1, groups ? groups.length : 1)
}

function computeDiagnostics(
  text: string,
  headings: HeadingItem[],
  internalAnchors: Array<{ target: string; line: number }>,
  missingAltImages: Array<{ src: string; line: number }>,
  glossary: GlossaryTerm[] = []
): DocumentDiagnostic[] {
  const diags: DocumentDiagnostic[] = []
  const validIds = new Set(headings.map((h) => h.id))

  // Broken internal anchors
  for (const anchor of internalAnchors) {
    if (!validIds.has(anchor.target)) {
      diags.push({
        id: `anchor-${anchor.line}-${anchor.target}`,
        severity: 'warning',
        category: 'anchor',
        message: `Broken internal link "#${anchor.target}" — no matching heading ID.`,
        line: anchor.line,
      })
    }
  }

  // Duplicate headings
  const seenTitles = new Map<string, number>()
  for (const h of headings) {
    const key = h.text.toLowerCase()
    if (seenTitles.has(key)) {
      diags.push({
        id: `dup-heading-${h.line}`,
        severity: 'info',
        category: 'structure',
        message: `Duplicate heading "${h.text}" (first seen on line ${seenTitles.get(key)}).`,
        line: h.line,
      })
    } else {
      seenTitles.set(key, h.line)
    }
  }

  // Missing image alt text
  missingAltImages.forEach((img, idx) => {
    diags.push({
      id: `alt-${idx}`,
      severity: 'warning',
      category: 'accessibility',
      message: `Image "${img.src || 'unknown'}" is missing descriptive alt text.`,
    })
  })

  // Terminology checks outside fenced code
  if (glossary.length > 0 && text.trim()) {
    const proseOnly = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`]+`/g, '')
    for (const term of glossary) {
      if (!term.term.trim() || !term.preferred.trim()) continue
      if (term.term === term.preferred) continue
      const flags = term.caseSensitive ? 'g' : 'gi'
      const escaped = term.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const re = new RegExp(`\\b${escaped}\\b`, flags)
      const matches = proseOnly.match(re)
      if (matches && matches.length > 0) {
        diags.push({
          id: `term-${term.id}`,
          severity: 'info',
          category: 'terminology',
          message: `Found ${matches.length}× "${term.term}" — preferred glossary term is "${term.preferred}".`,
        })
      }
    }
  }

  return diags
}
