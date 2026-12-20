import type { GlossaryTerm } from '../../shared/types'

export interface FindMatch {
  index: number
  length: number
  text: string
  line: number
  preview: string
}

export interface FindOptions {
  query: string
  isRegex: boolean
  caseSensitive: boolean
  wholeWord: boolean
  protectedTerms?: GlossaryTerm[]
}

const MAX_REGEX_LENGTH = 200
const MAX_MATCHES = 500

interface ProtectedRange {
  start: number
  end: number
}

/**
 * Computes character ranges in Markdown that should never be silently replaced:
 * fenced code blocks, inline code, URLs, and math blocks.
 */
export function getProtectedRanges(source: string): ProtectedRange[] {
  const ranges: ProtectedRange[] = []
  let fence: { start: number; marker: string } | null = null
  for (const line of source.matchAll(/^ {0,3}(`{3,}|~{3,})(.*)$/gm)) {
    if (!fence) {
      fence = { start: line.index, marker: line[1] }
    } else if (line[1].startsWith(fence.marker) && !line[2].trim()) {
      ranges.push({ start: fence.start, end: line.index + line[0].length })
      fence = null
    }
  }
  if (fence) ranges.push({ start: fence.start, end: source.length })
  const patterns = [
    /(`+)[^\n]+?\1/g,
    /^(?: {4}|\t).*$/gm,
    /\]\((?:[^()\n]|\([^()\n]*\))*\)/g,
    /\$\$[\s\S]*?\$\$/g,
    /(?<!\\)\$[^\n$]+\$/g,
    /(?:https?:\/\/|mailto:|tel:)[^\s>]+/gi,
  ]
  for (const pat of patterns) {
    for (const m of source.matchAll(pat)) {
      if (typeof m.index === 'number') {
        ranges.push({ start: m.index, end: m.index + m[0].length })
      }
    }
  }
  return ranges
}

export function buildSearchRegex(opts: FindOptions): { regex?: RegExp; error?: string } {
  if (!opts.query) return { error: 'Enter a search pattern.' }
  if (opts.isRegex && opts.query.length > MAX_REGEX_LENGTH) {
    return { error: `Regex pattern exceeds ${MAX_REGEX_LENGTH} character safety limit.` }
  }

  let pattern = opts.isRegex ? opts.query : opts.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  if (opts.wholeWord) {
    pattern = `\\b(?:${pattern})\\b`
  }

  const flags = opts.caseSensitive ? 'g' : 'gi'
  try {
    const regex = new RegExp(pattern, flags)
    return { regex }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid regular expression.' }
  }
}

export interface SearchResult {
  matches: FindMatch[]
  error?: string
  limited?: boolean
}

export function findTransformMatches(source: string, opts: FindOptions): SearchResult {
  const { regex, error } = buildSearchRegex(opts)
  if (error || !regex) return { matches: [], error }

  const protectedRanges = getProtectedRanges(source)
  for (const term of opts.protectedTerms ?? []) {
    if (!term.protected || !term.term.trim()) continue
    const { regex: termRegex } = buildSearchRegex({
      query: term.term.trim(),
      isRegex: false,
      caseSensitive: term.caseSensitive,
      wholeWord: false,
    })
    if (!termRegex) continue
    for (const m of source.matchAll(termRegex)) {
      protectedRanges.push({ start: m.index, end: m.index + m[0].length })
    }
  }
  protectedRanges.sort((a, b) => a.start - b.start)

  const matches: FindMatch[] = []
  const startedAt = Date.now()
  let protectedIndex = 0
  let line = 1
  let cursor = 0
  for (const match of source.matchAll(regex)) {
    if (Date.now() - startedAt > 250) {
      return { matches: [], error: 'Search timed out. Try a shorter pattern.' }
    }
    const index = match.index
    const length = match[0].length
    if (!length) continue
    while (protectedRanges[protectedIndex]?.end <= index) protectedIndex++
    if (protectedRanges[protectedIndex]?.start < index + length) continue
    if (matches.length === MAX_MATCHES) return { matches, limited: true }
    line += source.slice(cursor, index).match(/\n/g)?.length ?? 0
    cursor = index
    const lineStart = source.lastIndexOf('\n', index - 1) + 1
    const preview = source.slice(lineStart, lineStart + 140).split('\n', 1)[0]
    matches.push({ index, length, text: match[0], line, preview })
  }
  return { matches }
}

export function applyMatchesReplacement(
  source: string,
  matches: FindMatch[],
  replacement: string
): string {
  if (matches.length === 0) return source
  const sorted = [...matches].sort((a, b) => a.index - b.index)
  let out = ''
  let cursor = 0
  for (const m of sorted) {
    if (m.index < cursor || source.slice(m.index, m.index + m.length) !== m.text) return source
    out += source.slice(cursor, m.index) + replacement
    cursor = m.index + m.length
  }
  out += source.slice(cursor)
  return out
}

export type InlineTransformKind =
  | 'uppercase'
  | 'lowercase'
  | 'titlecase'
  | 'bold'
  | 'italic'
  | 'code'
  | 'highlight'
  | 'normalize_punctuation'
  | 'normalize_whitespace'

export function transformInlineText(text: string, kind: InlineTransformKind): string {
  switch (kind) {
    case 'uppercase':
      return text.toUpperCase()
    case 'lowercase':
      return text.toLowerCase()
    case 'titlecase':
      return text.replace(/(?<![\p{L}\p{N}])\p{L}/gu, (c) => c.toUpperCase())
    case 'bold':
      return `**${text}**`
    case 'italic':
      return `*${text}*`
    case 'code':
      return `\`${text}\``
    case 'highlight':
      return `==${text}==`
    case 'normalize_punctuation':
      return text
        .replace(/\.{3}/g, '…')
        .replace(/\s--\s/g, ' — ')
        .replace(/(\S)"/g, '$1”')
        .replace(/"(\S)/g, '“$1')
    case 'normalize_whitespace':
      return text
        .replace(/[ \t]+$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/ {2,}/g, ' ')
    default:
      return text
  }
}

export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\w-]*\n([\s\S]*?)```/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/(\*\*|__|\*|_|~~|==|`)/g, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+\[[ xX]\]\s+/gm, '• ')
    .replace(/^[-*+]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Lossy HTML -> Markdown converter for importing pasted/uploaded HTML snippets.
 */
export function htmlToMarkdownLossy(html: string): string {
  // A template stays inert while walking the tree, including external resources.
  const template = document.createElement('template')
  template.innerHTML = html
  template.content
    .querySelectorAll(
      'script, style, iframe, object, embed, svg, math, template, link, base, title, noscript, form'
    )
    .forEach((el) => el.remove())

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || ''
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    const inner = Array.from(el.childNodes).map(walk).join('')

    switch (tag) {
      case 'h1':
        return `\n# ${inner.trim()}\n\n`
      case 'h2':
        return `\n## ${inner.trim()}\n\n`
      case 'h3':
        return `\n### ${inner.trim()}\n\n`
      case 'h4':
        return `\n#### ${inner.trim()}\n\n`
      case 'p':
        return `${inner.trim()}\n\n`
      case 'br':
        return '  \n'
      case 'strong':
      case 'b':
        return `**${inner.trim()}**`
      case 'em':
      case 'i':
        return `*${inner.trim()}*`
      case 'code':
        return el.parentElement?.tagName.toLowerCase() === 'pre' ? inner : `\`${inner}\``
      case 'pre':
        return `\n\`\`\`\n${inner.trim()}\n\`\`\`\n\n`
      case 'blockquote':
        return `\n> ${inner.trim().replace(/\n/g, '\n> ')}\n\n`
      case 'li':
        return `- ${inner.trim()}\n`
      case 'ul':
      case 'ol':
        return `\n${inner}\n`
      case 'a': {
        const href = el.getAttribute('href') || ''
        return /^https?:|^mailto:|^#/i.test(href) ? `[${inner.trim()}](${href})` : inner
      }
      case 'hr':
        return '\n---\n\n'
      default:
        return inner
    }
  }

  return Array.from(template.content.childNodes)
    .map(walk)
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
